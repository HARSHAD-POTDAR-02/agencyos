from __future__ import annotations

import logging
import time
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.campaign_intelligence.agents.brand_intelligence import BrandIntelligenceAgent
from app.campaign_intelligence.agents.campaign_strategist import CampaignStrategistAgent
from app.campaign_intelligence.agents.content_architect import ContentArchitectAgent
from app.campaign_intelligence.agents.historical_performance import HistoricalPerformanceAgent
from app.campaign_intelligence.agents.market_research import MarketResearchAgent
from app.campaign_intelligence.agents.quality_evaluator import QualityEvaluatorAgent
from app.campaign_intelligence.schemas.brand import BrandContext
from app.campaign_intelligence.schemas.campaign import CampaignBrief
from app.campaign_intelligence.schemas.deliverables import DeliverablePlan
from app.campaign_intelligence.schemas.performance import PerformancePlaybook
from app.campaign_intelligence.schemas.quality import QualityEvaluation, QualityFinding
from app.campaign_intelligence.schemas.research import MarketResearchReport
from app.campaign_intelligence.schemas.strategy import CampaignStrategy, CreativeTerritories
from app.models.operational_workflow import (
    AssigneeType,
    ReviewDecision,
    TaskKind,
    TaskOutputVersion,
    WorkflowDependency,
    WorkflowJobQueue,
    WorkflowJobStatus,
    WorkflowRun,
    WorkflowTask,
    WorkflowTaskReview,
    WorkflowTaskStatus,
)
from app.services.dag_engine import DAGEngine
from app.services.live_progress import emit_live_event
from app.services.workflow_worker import WorkflowWorkerDaemon

logger = logging.getLogger(__name__)


def build_campaign_dag_definition(
    brief: CampaignBrief,
    human_reviewer_id: uuid.UUID | None = None,
    execution_mode: str = "copilot",
) -> tuple[list[dict[str, Any]], list[tuple[str, str]]]:
    """
    Constructs the upgraded Phase 1-6 operational DAG:

    1. agency_objective (system)
    2. create_workflow_plan (system) [depends: 1]
    3. brand_intelligence (ai_agent) [depends: 2]
    4. historical_performance (ai_agent) [depends: 3]
    5. strategy_ideation (ai_agent) [depends: 3, 4]
    6. market_research (ai_agent) [depends: 3, 5]
    7. campaign_strategy (ai_agent) [depends: 3, 4, 5, 6]
    8. strategic_qa (ai_agent) [depends: 7]
    9. human_strategy_approval (human_approval in copilot; auto-system in autopilot) [depends: 8]
    10. content_architecture (ai_agent) [depends: 9]
    11. final_quality_audit (ai_agent) [depends: 10]
    12. client_approval (human_approval) [depends: 11]
    13. publishing_execution (system) [depends: 12]
    14. performance_feedback (system) [depends: 13]
    """
    brief_dict = brief.model_dump(mode="json")
    is_autopilot = (execution_mode or "copilot").lower() == "autopilot"

    tasks_def: list[dict[str, Any]] = [
        # Step 1: Objective Ingestion
        {
            "task_key": "agency_objective",
            "title": "Agency Objective & Brief Ingestion",
            "description": f"Ingest and validate campaign objective for {brief.objective}",
            "task_kind": TaskKind.system_deterministic,
            "assignee_type": AssigneeType.system,
            "input_payload": {"brief": brief_dict},
        },
        # Step 2: Workflow Plan Generation
        {
            "task_key": "create_workflow_plan",
            "title": "Workflow Plan Synthesis",
            "description": "Synthesize operational DAG tasks, shared contract, and tenant boundaries",
            "task_kind": TaskKind.system_deterministic,
            "assignee_type": AssigneeType.system,
            "input_payload": {"brief": brief_dict},
        },
        # Step 3: Brand Intelligence (Parallel 1)
        {
            "task_key": "brand_intelligence",
            "title": "Brand Intelligence & Positioning Audit",
            "description": "Deterministic brand retrieval, prohibited term check, and tone boundaries",
            "task_kind": TaskKind.ai_agent,
            "assignee_type": AssigneeType.agent,
            "agent_identifier": "brand_intelligence",
            "input_payload": {"brief": brief_dict},
        },
        # Step 4: Market Research (Parallel 2)
        {
            "task_key": "market_research",
            "title": "Market & Competitor Research",
            "description": "Audience pain points, competitor gaps, and format trends",
            "task_kind": TaskKind.ai_agent,
            "assignee_type": AssigneeType.agent,
            "agent_identifier": "market_research",
            "input_payload": {"brief": brief_dict},
        },
        # Step 5: Historical Performance (Parallel 3)
        {
            "task_key": "historical_performance",
            "title": "Historical Performance & Fatigue Analysis",
            "description": "Statistical performance analysis, winning angles, and audience fatigue signals",
            "task_kind": TaskKind.ai_agent,
            "assignee_type": AssigneeType.agent,
            "agent_identifier": "historical_performance",
            "input_payload": {"brief": brief_dict},
        },
        # Step 5: Strategy Ideation (Multiple Creative Territories + Research Requests)
        {
            "task_key": "strategy_ideation",
            "title": "Creative Territory Ideation",
            "description": "Proposes 2-3 distinct creative territories and targeted research hypotheses",
            "task_kind": TaskKind.ai_agent,
            "assignee_type": AssigneeType.agent,
            "agent_identifier": "strategy_ideation",
            "input_payload": {"brief": brief_dict, "execution_mode": execution_mode},
        },
        # Step 6: Campaign Strategy Synthesis & Finalization
        {
            "task_key": "campaign_strategy",
            "title": "Campaign Strategy & Positioning Synthesis",
            "description": "Evaluates territories against research, rejects weak directions, and locks blueprint",
            "task_kind": TaskKind.ai_agent,
            "assignee_type": AssigneeType.agent,
            "agent_identifier": "campaign_strategy",
            "input_payload": {"brief": brief_dict, "execution_mode": execution_mode},
        },
        # Step 6b: Strategic QA Gate
        {
            "task_key": "strategic_qa",
            "title": "Strategic QA & Differentiation Gate",
            "description": "Evaluates strategic coherence, research grounding, and differentiation before content",
            "task_kind": TaskKind.ai_agent,
            "assignee_type": AssigneeType.agent,
            "agent_identifier": "strategic_qa",
            "input_payload": {"brief": brief_dict, "execution_mode": execution_mode},
        },
        # Step 7: Human Strategy Checkpoint (Co-Pilot pause or Autopilot auto-approve)
        {
            "task_key": "human_strategy_approval",
            "title": "Human Strategy Checkpoint" if not is_autopilot else "Autopilot Strategy Gate",
            "description": (
                "Human review of creative territories, strategic blueprint, and strategic QA before content production"
                if not is_autopilot
                else "Autopilot mode: automatically advances approved strategic blueprint to content generation"
            ),
            "task_kind": TaskKind.system_deterministic if is_autopilot else TaskKind.human_approval,
            "assignee_type": AssigneeType.system if is_autopilot else AssigneeType.human,
            "agent_identifier": None,
            "human_assignee_id": None if is_autopilot else human_reviewer_id,
            "input_payload": {"execution_mode": execution_mode},
        },
        # Step 8: Content Architecture
        {
            "task_key": "content_architecture",
            "title": "Polymorphic Content Architecture",
            "description": "Generates granular, production-ready deliverable plans matching contract quotas",
            "task_kind": TaskKind.ai_agent,
            "assignee_type": AssigneeType.agent,
            "agent_identifier": "content_architecture",
            "input_payload": {"brief": brief_dict},
        },
        # Step 9: Global Quality Audit
        {
            "task_key": "final_quality_audit",
            "title": "Global Quality & Factual Verification Audit",
            "description": "Evaluates deliverables against prohibited terms, contract quotas, and brand compliance",
            "task_kind": TaskKind.ai_agent,
            "assignee_type": AssigneeType.agent,
            "agent_identifier": "quality_evaluator",
            "input_payload": {"brief": brief_dict},
        },
        # Step 10: Client Approval Checkpoint
        {
            "task_key": "client_approval",
            "title": "Client Final Approval Checkpoint",
            "description": "Final sign-off by client stakeholders prior to publication dispatch",
            "task_kind": TaskKind.human_approval,
            "assignee_type": AssigneeType.human,
            "human_assignee_id": human_reviewer_id,
            "input_payload": {},
        },
        # Step 11: Publishing & Multi-Channel Execution
        {
            "task_key": "publishing_execution",
            "title": "Publishing & Multi-Channel Dispatch",
            "description": "Enqueues approved deliverables into durable publication jobs for Instagram, Facebook, LinkedIn",
            "task_kind": TaskKind.system_deterministic,
            "assignee_type": AssigneeType.system,
            "input_payload": {},
        },
        # Step 12: Live Performance Feedback
        {
            "task_key": "performance_feedback",
            "title": "Live Performance Feedback Ingestion",
            "description": "Aggregates initial post engagement, comments, and conversion metrics",
            "task_kind": TaskKind.system_deterministic,
            "assignee_type": AssigneeType.system,
            "input_payload": {},
        },
    ]

    dependencies_def: list[tuple[str, str]] = [
        ("create_workflow_plan", "agency_objective"),
        ("brand_intelligence", "create_workflow_plan"),
        ("historical_performance", "brand_intelligence"),
        ("strategy_ideation", "brand_intelligence"),
        ("strategy_ideation", "historical_performance"),
        ("market_research", "brand_intelligence"),
        ("market_research", "strategy_ideation"),
        ("campaign_strategy", "brand_intelligence"),
        ("campaign_strategy", "historical_performance"),
        ("campaign_strategy", "strategy_ideation"),
        ("campaign_strategy", "market_research"),
        ("strategic_qa", "campaign_strategy"),
        ("human_strategy_approval", "strategic_qa"),
        ("content_architecture", "human_strategy_approval"),
        ("final_quality_audit", "content_architecture"),
        ("client_approval", "final_quality_audit"),
        ("publishing_execution", "client_approval"),
        ("performance_feedback", "publishing_execution"),
    ]

    return tasks_def, dependencies_def


async def get_upstream_task_outputs(
    db: AsyncSession,
    task_id: uuid.UUID,
) -> dict[str, dict[str, Any]]:
    """
    Retrieves all active output payloads of parent tasks that the given task depends on.
    Returns: { "task_key": output_payload_dict, ... }
    """
    dep_stmt = select(WorkflowDependency.depends_on_task_id).where(
        WorkflowDependency.task_id == task_id
    )
    parent_ids = (await db.execute(dep_stmt)).scalars().all()

    outputs_by_key: dict[str, dict[str, Any]] = {}
    for pid in parent_ids:
        ptask = await db.get(WorkflowTask, pid)
        if not ptask:
            continue
        ver_stmt = (
            select(TaskOutputVersion.output_payload)
            .where(
                TaskOutputVersion.task_id == pid,
                TaskOutputVersion.is_active == True,  # noqa: E712
            )
            .order_by(TaskOutputVersion.version_number.desc())
            .limit(1)
        )
        payload = (await db.execute(ver_stmt)).scalar_one_or_none()
        if payload is not None:
            outputs_by_key[ptask.task_key] = payload

    return outputs_by_key


def _build_invocation_telemetry(agent_model_name: str, latency_ms: int) -> list[dict[str, Any]]:
    is_nim = any(agent_model_name.startswith(p) for p in ("nvidia/", "minimaxai/", "mistralai/"))
    provider = "nvidia_nim" if is_nim else "groq"
    return [
        {
            "provider": provider,
            "model_identifier": agent_model_name,
            "prompt_tokens": None,
            "completion_tokens": None,
            "total_tokens": None,
            "cost_usd": Decimal("0.000000"),
            "latency_ms": max(1, latency_ms),
            "invocation_status": "success",
        }
    ]


# ===========================================================================
# Specialist Agent Handlers
# ===========================================================================

async def execute_brand_intelligence(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Worker executor for Brand Intelligence agent."""
    brief_data = task.input_payload.get("brief", {}) if task.input_payload else {}
    brief = CampaignBrief.model_validate(brief_data)

    emit_live_event(run.id, "brand_intelligence", "Loading brand voice, verified offers & compliance boundaries...")
    start_time = time.monotonic()
    agent = BrandIntelligenceAgent()
    brand_context = await agent.run(brief=brief, db=db)
    latency_ms = int((time.monotonic() - start_time) * 1000)
    emit_live_event(
        run.id,
        "brand_intelligence",
        f"Loaded {len(brand_context.verified_offers)} verified offers & {len(brand_context.prohibited_terms)} prohibited terms",
        status="completed",
    )

    output = brand_context.model_dump(mode="json")
    invocations = _build_invocation_telemetry(agent.model_name, latency_ms)
    return output, invocations


async def execute_strategy_ideation(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Worker executor for Strategy Ideation (proposes multiple creative territories & research requests)."""
    parents = await get_upstream_task_outputs(db, task.id)
    if not parents:
        parents = await _get_all_ancestor_outputs(db, task.id)

    brief_data = task.input_payload.get("brief", {}) if task.input_payload else {}
    brief = CampaignBrief.model_validate(brief_data)
    brand_context = BrandContext.model_validate(parents["brand_intelligence"]) if "brand_intelligence" in parents else None
    performance_playbook = PerformancePlaybook.model_validate(parents["historical_performance"]) if "historical_performance" in parents else None

    emit_live_event(run.id, "strategy_ideation", "Ideating 2-3 distinct creative territories & research questions...")
    start_time = time.monotonic()
    agent = CampaignStrategistAgent()
    territories = await agent.ideate(
        brief=brief,
        brand_context=brand_context,
        performance_playbook=performance_playbook,
        campaign_id=getattr(run, "campaign_id", None) or (task.input_payload or {}).get("campaign_id"),
    )
    latency_ms = int((time.monotonic() - start_time) * 1000)
    names = ", ".join(t.name for t in territories.territories[:3])
    emit_live_event(run.id, "strategy_ideation", f"Proposed territories: {names}", status="completed")
    output = territories.model_dump(mode="json")
    invocations = _build_invocation_telemetry(agent.model_name, latency_ms)
    return output, invocations


async def execute_market_research(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Worker executor for hypothesis-driven Market Research agent."""
    parents = await get_upstream_task_outputs(db, task.id)
    all_ancestors = await _get_all_ancestor_outputs(db, task.id)
    brand_context_data = parents.get("brand_intelligence") or all_ancestors.get("brand_intelligence")
    brand_context = BrandContext.model_validate(brand_context_data) if brand_context_data else None

    territories_data = parents.get("strategy_ideation") or all_ancestors.get("strategy_ideation")
    creative_territories = CreativeTerritories.model_validate(territories_data) if territories_data else None

    brief_data = task.input_payload.get("brief", {}) if task.input_payload else {}
    brief = CampaignBrief.model_validate(brief_data)

    emit_live_event(run.id, "market_research", "Researching market trends & validating territory hypotheses...")
    start_time = time.monotonic()
    agent = MarketResearchAgent()
    research_report = await agent.run(
        brief=brief,
        brand_context=brand_context,
        creative_territories=creative_territories,
    )
    latency_ms = int((time.monotonic() - start_time) * 1000)
    verified_cnt = sum(1 for f in (research_report.findings or []) if getattr(f, "provenance_validated", False))
    emit_live_event(
        run.id,
        "market_research",
        f"Synthesized {len(research_report.findings or [])} findings ({verified_cnt} source-verified)",
        status="completed",
    )

    output = research_report.model_dump(mode="json")
    invocations = _build_invocation_telemetry(agent.model_name, latency_ms)
    return output, invocations


async def execute_historical_performance(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Worker executor for Historical Performance agent."""
    parents = await get_upstream_task_outputs(db, task.id)
    brand_context_data = parents.get("brand_intelligence")
    if not brand_context_data:
        all_ancestors = await _get_all_ancestor_outputs(db, task.id)
        brand_context_data = all_ancestors.get("brand_intelligence")
    brand_context = BrandContext.model_validate(brand_context_data) if brand_context_data else None

    brief_data = task.input_payload.get("brief", {}) if task.input_payload else {}
    brief = CampaignBrief.model_validate(brief_data)

    emit_live_event(run.id, "historical_performance", "Analyzing historical campaign metrics & data sufficiency...")
    start_time = time.monotonic()
    agent = HistoricalPerformanceAgent()
    playbook = await agent.run(brief=brief, db=db, brand_context=brand_context)
    latency_ms = int((time.monotonic() - start_time) * 1000)
    emit_live_event(
        run.id,
        "historical_performance",
        f"Performance check: {playbook.data_sufficiency.value}",
        status="completed",
    )

    output = playbook.model_dump(mode="json")
    invocations = _build_invocation_telemetry(agent.model_name, latency_ms)
    return output, invocations


async def execute_campaign_strategy(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Worker executor for Campaign Strategist agent (Barrier synchronization of parallel intelligence)."""
    parents = await get_upstream_task_outputs(db, task.id)
    
    brief_data = task.input_payload.get("brief", {}) if task.input_payload else {}
    brief = CampaignBrief.model_validate(brief_data)

    # Reconstruct parent schema instances
    all_ancestors = await _get_all_ancestor_outputs(db, task.id)
    brand_data = parents.get("brand_intelligence") or all_ancestors.get("brand_intelligence")
    research_data = parents.get("market_research") or all_ancestors.get("market_research")
    perf_data = parents.get("historical_performance") or all_ancestors.get("historical_performance")
    territories_data = parents.get("strategy_ideation") or all_ancestors.get("strategy_ideation")

    brand_context = BrandContext.model_validate(brand_data) if brand_data else None
    market_research = MarketResearchReport.model_validate(research_data) if research_data else None
    performance_playbook = PerformancePlaybook.model_validate(perf_data) if perf_data else None
    creative_territories = CreativeTerritories.model_validate(territories_data) if territories_data else None

    emit_live_event(run.id, "campaign_strategy", "Evaluating territories, rejecting weak directions & locking blueprint...")
    start_time = time.monotonic()
    agent = CampaignStrategistAgent()
    revision_instructions = (task.input_payload or {}).get("revision_instructions")
    strategy = await agent.run(
        brief=brief,
        brand_context=brand_context,
        market_research=market_research,
        performance_playbook=performance_playbook,
        creative_territories=creative_territories,
        revision_instructions=revision_instructions,
        campaign_id=getattr(run, "campaign_id", None) or (task.input_payload or {}).get("campaign_id"),
    )
    latency_ms = int((time.monotonic() - start_time) * 1000)
    emit_live_event(
        run.id,
        "campaign_strategy",
        f"Locked blueprint v{strategy.blueprint_version}: '{strategy.campaign_theme}' ({len(strategy.deliverable_slots)} slots)",
        status="completed",
    )

    output = strategy.model_dump(mode="json")
    invocations = _build_invocation_telemetry(agent.model_name, latency_ms)
    return output, invocations


async def execute_content_architecture(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Worker executor for Content Architect agent with Selective Repair Support."""
    brief_data = task.input_payload.get("brief", {}) if task.input_payload else {}
    brief = CampaignBrief.model_validate(brief_data)

    payload = task.input_payload or {}
    repair_raw = payload.get("repair_instruction") or payload.get("repair_instructions")
    repair_instructions = [str(repair_raw)] if isinstance(repair_raw, str) else (repair_raw if isinstance(repair_raw, list) else None)
    failing_indices = payload.get("failing_indices") or payload.get("failing_deliverable_indices")
    findings_data = payload.get("findings") or []
    findings = [QualityFinding.model_validate(f) for f in findings_data] if findings_data else []

    # Find strategy and brand context from upstream outputs
    all_ancestor_outputs = await _get_all_ancestor_outputs(db, task.id)
    strategy_data = all_ancestor_outputs.get("campaign_strategy")
    strategy = CampaignStrategy.model_validate(strategy_data) if strategy_data else None
    brand_context_data = all_ancestor_outputs.get("brand_intelligence")
    brand_context = BrandContext.model_validate(brand_context_data) if brand_context_data else None

    # Load prior TaskOutputVersion from PostgreSQL for selective repair
    prior_output_stmt = (
        select(TaskOutputVersion)
        .join(WorkflowTask, WorkflowTask.id == TaskOutputVersion.task_id)
        .where(
            WorkflowTask.workflow_run_id == run.id,
            WorkflowTask.task_key == "content_architecture",
            TaskOutputVersion.is_active == True,  # noqa: E712
        )
        .order_by(TaskOutputVersion.version_number.desc())
    )
    prior_output_res = await db.execute(prior_output_stmt)
    prior_version = prior_output_res.scalars().first()

    existing_deliverables: list[DeliverablePlan] = []
    if prior_version and prior_version.output_payload:
        prior_delivs = prior_version.output_payload.get("deliverables") or []
        existing_deliverables = [DeliverablePlan.model_validate(d) for d in prior_delivs]

    start_time = time.monotonic()
    # Generate 1 deliverable per LLM call (full focus per piece) with up to 3 parallel slots per wave.
    agent = ContentArchitectAgent(batch_size=1, max_concurrency=3)
    campaign_id = getattr(run, "campaign_id", None) or (task.input_payload or {}).get("campaign_id")
    if strategy:
        if existing_deliverables and failing_indices:
            emit_live_event(run.id, "content_architecture", f"Selectively repairing failing deliverable(s) {failing_indices}...")
            deliverables = await agent.repair_deliverables(
                existing_deliverables=existing_deliverables,
                failing_indices=[int(i) for i in failing_indices],
                findings=findings,
                strategy=strategy,
                brand_context=brand_context,
                brief=brief,
                campaign_id=campaign_id,
            )
            emit_live_event(run.id, "content_architecture", f"Repaired deliverable(s) {failing_indices} & verified hook diversity", status="completed")
        else:
            emit_live_event(run.id, "content_architecture", f"Architecting {len(strategy.deliverable_slots)} deliverables in parallel...")
            deliverables = await agent.run(
                strategy=strategy,
                brief=brief,
                brand_context=brand_context,
                revision_instructions=repair_instructions,
                campaign_id=campaign_id,
                run_id=run.id,
            )
            emit_live_event(run.id, "content_architecture", f"Completed {len(deliverables)} deliverables with captions, hashtags & storyboards", status="completed")
    else:
        deliverables = []
    latency_ms = int((time.monotonic() - start_time) * 1000)

    output = {"deliverables": [d.model_dump(mode="json") for d in deliverables]}
    invocations = _build_invocation_telemetry(agent.model_name, latency_ms)
    return output, invocations


async def execute_quality_evaluation(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Worker executor for Global Quality Evaluator agent."""
    all_ancestors = await _get_all_ancestor_outputs(db, task.id)
    
    brief_data = task.input_payload.get("brief", {}) if task.input_payload else {}
    brief = CampaignBrief.model_validate(brief_data)

    content_data = all_ancestors.get("content_architecture", {})
    deliv_dicts = content_data.get("deliverables", [])
    deliverables = [DeliverablePlan.model_validate(d) for d in deliv_dicts]

    strategy_data = all_ancestors.get("campaign_strategy")
    strategy = CampaignStrategy.model_validate(strategy_data) if strategy_data else None

    brand_data = all_ancestors.get("brand_intelligence")
    brand_context = BrandContext.model_validate(brand_data) if brand_data else None

    emit_live_event(run.id, "quality_evaluator", f"Auditing {len(deliverables)} deliverables against hard gates & brand compliance...")
    start_time = time.monotonic()
    agent = QualityEvaluatorAgent()
    eval_result: QualityEvaluation = await agent.evaluate(
        deliverables=deliverables,
        strategy=strategy,
        brief=brief,
        brand_context=brand_context,
    )
    latency_ms = int((time.monotonic() - start_time) * 1000)
    emit_live_event(
        run.id,
        "quality_evaluator",
        f"Content QA: {int(round(eval_result.compliance_score * 100))}% compliant ({'Approved' if eval_result.is_approved_for_human_review else 'Repairing flagged slots'})",
        status="completed",
    )

    output = eval_result.model_dump(mode="json")
    if eval_result.revision_required:
        output["selective_repair_requested"] = True
        output["failing_deliverable_indices"] = eval_result.failing_deliverable_indices
        instructions = (
            eval_result.revision_instruction.instructions
            if eval_result.revision_instruction
            else ["Correct identified compliance and quality defects."]
        )
        output["repair_instructions"] = "; ".join(instructions)
        output["findings"] = [f.model_dump(mode="json") for f in eval_result.findings]

    invocations = _build_invocation_telemetry(agent.model_name, latency_ms)
    return output, invocations


async def _get_all_ancestor_outputs(
    db: AsyncSession,
    task_id: uuid.UUID,
) -> dict[str, dict[str, Any]]:
    """Recursively queries all ancestor tasks' active output payloads in the workflow run."""
    curr_task = await db.get(WorkflowTask, task_id)
    if not curr_task:
        return {}

    # Query all completed tasks in this workflow run
    stmt = (
        select(WorkflowTask.task_key, TaskOutputVersion.output_payload)
        .join(TaskOutputVersion, TaskOutputVersion.task_id == WorkflowTask.id)
        .where(
            WorkflowTask.workflow_run_id == curr_task.workflow_run_id,
            WorkflowTask.status == WorkflowTaskStatus.completed,
            TaskOutputVersion.is_active == True,  # noqa: E712
        )
        .order_by(TaskOutputVersion.version_number.desc())
    )
    res = await db.execute(stmt)
    ancestors: dict[str, dict[str, Any]] = {}
    for task_key, payload in res.all():
        if task_key not in ancestors:
            ancestors[task_key] = payload
    return ancestors


async def execute_strategic_qa(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Worker executor for Strategic QA Evaluation (prior to Human Approval)."""
    all_ancestors = await _get_all_ancestor_outputs(db, task.id)
    brief_data = task.input_payload.get("brief", {}) if task.input_payload else {}
    brief = CampaignBrief.model_validate(brief_data)

    strategy_data = all_ancestors.get("campaign_strategy")
    strategy = CampaignStrategy.model_validate(strategy_data) if strategy_data else None
    brand_data = all_ancestors.get("brand_intelligence")
    brand_context = BrandContext.model_validate(brand_data) if brand_data else None
    research_data = all_ancestors.get("market_research")
    market_research = MarketResearchReport.model_validate(research_data) if research_data else None
    territories_data = all_ancestors.get("strategy_ideation")
    creative_territories = CreativeTerritories.model_validate(territories_data) if territories_data else None

    emit_live_event(run.id, "strategic_qa", "Evaluating strategic hard gates, research grounding & differentiation...")
    start_time = time.monotonic()
    agent = QualityEvaluatorAgent()
    if strategy:
        eval_result = await agent.evaluate_strategy(
            strategy=strategy,
            brief=brief,
            brand_context=brand_context,
            market_research=market_research,
            creative_territories=creative_territories,
        )
    else:
        eval_result = QualityEvaluation(
            overall_compliance_score=0.0,
            is_approved_for_human_review=False,
            revision_required=True,
        )
    latency_ms = int((time.monotonic() - start_time) * 1000)
    emit_live_event(
        run.id,
        "strategic_qa",
        f"Strategic QA: {'Passed' if eval_result.is_approved_for_human_review else 'Revision requested'} ({int(round(eval_result.compliance_score * 100))}%)",
        status="completed",
    )
    return eval_result.model_dump(mode="json"), _build_invocation_telemetry(agent.model_name, latency_ms)


async def execute_autopilot_approval(
    task: WorkflowTask,
    run: WorkflowRun,
    db: AsyncSession,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Deterministic auto-approval executor for Autopilot execution mode."""
    return {
        "decision": "approved",
        "execution_mode": "autopilot",
        "approved_at": datetime.now(timezone.utc).isoformat(),
    }, []


async def mark_deliverables_stale_for_blueprint_change(
    db: AsyncSession,
    run_id: uuid.UUID,
    new_blueprint_version: int,
) -> int:
    """
    Phase 5 Versioning: When the Campaign Blueprint is edited or regenerated,
    mark previously generated deliverables whose parent_blueprint_version < new_blueprint_version
    as artifact_status='stale' without discarding them.
    """
    stmt = (
        select(TaskOutputVersion)
        .join(WorkflowTask, WorkflowTask.id == TaskOutputVersion.task_id)
        .where(
            WorkflowTask.workflow_run_id == run_id,
            WorkflowTask.task_key == "content_architecture",
            TaskOutputVersion.is_active == True,  # noqa: E712
        )
        .order_by(TaskOutputVersion.version_number.desc())
    )
    ver = (await db.execute(stmt)).scalars().first()
    if not ver or not ver.output_payload:
        return 0

    payload = dict(ver.output_payload)
    delivs = list(payload.get("deliverables") or [])
    updated_count = 0
    for d in delivs:
        if isinstance(d, dict) and int(d.get("parent_blueprint_version", 1)) < new_blueprint_version:
            d["artifact_status"] = "stale"
            updated_count += 1
    if updated_count:
        payload["deliverables"] = delivs
        ver.output_payload = payload
        await db.flush()
    return updated_count


def register_all_campaign_executors(worker: WorkflowWorkerDaemon) -> None:
    """Registers all campaign intelligence specialist executors on the worker daemon."""
    worker.register_executor("brand_intelligence", execute_brand_intelligence)
    worker.register_executor("strategy_ideation", execute_strategy_ideation)
    worker.register_executor("market_research", execute_market_research)
    worker.register_executor("historical_performance", execute_historical_performance)
    worker.register_executor("campaign_strategy", execute_campaign_strategy)
    worker.register_executor("strategic_qa", execute_strategic_qa)
    worker.register_executor("human_strategy_approval", execute_autopilot_approval)
    worker.register_executor("autopilot_approval", execute_autopilot_approval)
    worker.register_executor("content_architecture", execute_content_architecture)
    worker.register_executor("quality_evaluator", execute_quality_evaluation)


async def record_human_approval(
    db: AsyncSession,
    task_id: uuid.UUID,
    reviewer_id: uuid.UUID,
    decision: ReviewDecision,
    feedback_notes: str | None = None,
) -> list[uuid.UUID]:
    """
    Submits a human checkpoint review decision.
    If approved:
    1. Creates immutable WorkflowTaskReview record.
    2. Marks human task as completed.
    3. Calls DAGEngine.on_task_completed to atomically unblock downstream AI tasks.
    """
    task = await db.get(WorkflowTask, task_id, with_for_update=True)
    if not task:
        raise ValueError(f"Task {task_id} not found.")

    if task.task_kind != TaskKind.human_approval:
        raise ValueError(f"Task {task_id} is of kind '{task.task_kind}', not human_approval.")

    # Record review
    review = WorkflowTaskReview(
        task_id=task.id,
        reviewer_id=reviewer_id,
        decision=decision,
        feedback_notes=feedback_notes,
    )
    db.add(review)
    await db.flush()

    if decision == ReviewDecision.approved:
        unblocked = await DAGEngine.on_task_completed(
            db=db,
            completed_task_id=task.id,
            output_payload={"review_decision": "approved", "feedback": feedback_notes},
            author_type="human",
            author_id=str(reviewer_id),
            change_summary="Human checkpoint approved by agency/client operator.",
        )
        return unblocked
    elif decision == ReviewDecision.changes_requested:
        # Request changes on human_strategy_approval: re-queue campaign_strategy with human feedback
        if task.task_key == "human_strategy_approval":
            strat_stmt = select(WorkflowTask).where(
                WorkflowTask.workflow_run_id == task.workflow_run_id,
                WorkflowTask.task_key == "campaign_strategy",
            )
            strat_task = (await db.execute(strat_stmt)).scalars().first()
            if strat_task:
                payload_copy = dict(strat_task.input_payload or {})
                payload_copy["revision_instructions"] = (
                    feedback_notes or "Revise the strategy based on Creative Director feedback."
                )
                strat_task.input_payload = payload_copy
                strat_task.status = WorkflowTaskStatus.ready
                task.status = WorkflowTaskStatus.pending
                await db.commit()
                return [strat_task.id]
        task.status = WorkflowTaskStatus.waiting_for_human
        await db.commit()
        return []
    else:  # rejected
        task.status = WorkflowTaskStatus.failed
        await DAGEngine.on_task_failed(db, task.id, error_message=feedback_notes or "Rejected by human reviewer")
        return []
