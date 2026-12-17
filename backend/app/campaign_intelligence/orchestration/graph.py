from __future__ import annotations

import functools
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Literal

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import Command, interrupt
from sqlalchemy.ext.asyncio import AsyncSession

from app.campaign_intelligence.agents.brand_intelligence import brand_intelligence_node
from app.campaign_intelligence.agents.campaign_strategist import (
    campaign_strategist_node,
    strategy_ideation_node,
)
from app.campaign_intelligence.agents.content_architect import content_architect_node
from app.campaign_intelligence.agents.historical_performance import performance_analysis_node
from app.campaign_intelligence.agents.market_research import market_research_node
from app.campaign_intelligence.agents.quality_evaluator import (
    quality_evaluator_node,
    strategic_qa_node,
)
from app.campaign_intelligence.orchestration.state import CampaignState
from app.core.database import AsyncSessionLocal

logger = logging.getLogger(__name__)


def route_strategic_qa(
    state: CampaignState,
) -> Literal["human_approval", "campaign_strategist", "strategy_ideation", "market_research"]:
    """
    Route after Strategic QA evaluation (Phase 2 & Phase 4 controlled reinvocation).
    Enforces a max-2 retry circuit breaker on strategic_qa loops.
    """
    evaluation = state.get("strategic_qa_evaluation")
    if not evaluation:
        return "human_approval"

    if evaluation.is_approved_for_human_review or not evaluation.revision_required:
        return "human_approval"

    retry_counts = dict(state.get("stage_retry_counts") or {})
    strategic_retries = retry_counts.get("strategic_qa", 0)
    max_revisions = state.get("max_revisions", 2)
    if strategic_retries >= max_revisions:
        logger.warning(
            f"Strategic QA reached circuit breaker ({strategic_retries}/{max_revisions}). "
            "Escalating to human_approval."
        )
        return "human_approval"

    instruction = evaluation.revision_instruction
    target = instruction.target_agent if instruction else "campaign_strategist"
    if target == "market_research":
        return "market_research"
    if target == "strategy_ideation":
        return "strategy_ideation"
    if target == "human":
        return "human_approval"
    return "campaign_strategist"


async def human_approval_node(state: CampaignState) -> dict[str, Any]:
    """
    Phase 3 Human Approval Checkpoint:
    - In 'autopilot' mode: logs strategic QA outcome and proceeds directly to content generation.
    - In 'copilot' mode: pauses via LangGraph interrupt() so a human can approve,
      select an alternative creative territory, edit the blueprint, request changes, or cancel.
    """
    execution_mode = state.get("execution_mode", "copilot")
    now_iso = datetime.now(timezone.utc).isoformat()

    if execution_mode == "autopilot":
        logger.info("Human approval bypassed in autopilot execution mode.")
        return {
            "human_approval_decision": "approved",
            "workflow_status": "generating_content",
            "current_agent": "human_approval",
            "progress_events": [{
                "stage": "human_approval",
                "status": "completed",
                "label": "Autopilot mode: Blueprint auto-approved for content generation",
                "timestamp": now_iso,
            }],
        }

    # If already explicitly approved in state (e.g., pre-approved test or resume)
    if state.get("human_approval_decision") == "approved":
        return {
            "workflow_status": "generating_content",
            "current_agent": "human_approval",
        }

    strategy = state.get("campaign_strategy")
    territories = state.get("creative_territories")
    strategic_qa = state.get("strategic_qa_evaluation")

    resume_payload = interrupt({
        "stage": "human_approval",
        "message": "Review creative territories, campaign blueprint, and strategic QA before content generation.",
        "blueprint_version": state.get("blueprint_version", 1),
        "campaign_strategy": strategy.model_dump() if strategy else None,
        "creative_territories": territories.model_dump() if territories else None,
        "strategic_qa_evaluation": strategic_qa.model_dump() if strategic_qa else None,
    })

    if not isinstance(resume_payload, dict):
        resume_payload = {"decision": str(resume_payload or "approved")}

    decision = str(resume_payload.get("decision", "approved")).lower()
    feedback = resume_payload.get("feedback")
    selected_territory_ids = resume_payload.get("selected_territory_ids")
    blueprint_edits = resume_payload.get("blueprint_edits") or {}

    updates: dict[str, Any] = {
        "current_agent": "human_approval",
        "human_approval_decision": decision,
        "progress_events": [{
            "stage": "human_approval",
            "status": "completed" if decision == "approved" else decision,
            "label": f"Human checkpoint resolved: {decision}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }],
    }

    if feedback:
        updates["human_feedback"] = feedback

    if decision == "cancelled":
        updates["workflow_status"] = "cancelled"
        return updates

    if decision in ("revise", "changes_requested"):
        updates["workflow_status"] = "revising_strategy"
        updates["blueprint_edits"] = blueprint_edits
        return updates

    # Approved (possibly with territory selection or inline blueprint edits)
    if strategy and (selected_territory_ids or blueprint_edits):
        edited = strategy.model_copy(deep=True)
        if selected_territory_ids:
            edited.selected_territory_ids = list(selected_territory_ids)
        for field_name, field_val in blueprint_edits.items():
            if hasattr(edited, field_name):
                setattr(edited, field_name, field_val)
        new_ver = max(state.get("blueprint_version", 1), getattr(edited, "blueprint_version", 1)) + 1
        edited.blueprint_version = new_ver
        updates["campaign_strategy"] = edited
        updates["blueprint_version"] = new_ver
        updates["blueprint_edits"] = blueprint_edits

    updates["human_approval_decision"] = "approved"
    updates["workflow_status"] = "generating_content"
    return updates


def route_human_approval(
    state: CampaignState,
) -> Literal["content_architect", "campaign_strategist", "__end__"]:
    """Route after human approval checkpoint."""
    decision = (state.get("human_approval_decision") or "approved").lower()
    if decision == "cancelled":
        return END
    if decision in ("revise", "changes_requested"):
        return "campaign_strategist"
    return "content_architect"


def route_quality_gate(
    state: CampaignState,
) -> Literal["content_architect", "campaign_strategist", "market_research", "__end__"]:
    """
    Evaluates Content Quality Gate findings and determines next routing target.
    Enforces max_revisions (default 2) circuit breaker.
    """
    evaluation = state.get("quality_evaluation")
    if not evaluation:
        logger.warning("Quality evaluation missing at quality gate; routing to END.")
        return END

    if evaluation.is_approved_for_human_review or not evaluation.revision_required:
        logger.info("Quality gate passed. Routing to END (awaiting final human approval).")
        return END

    revision_count = state.get("revision_count", 0)
    max_revisions = state.get("max_revisions", 2)
    if revision_count >= max_revisions:
        logger.warning(f"Quality gate reached maximum revisions ({revision_count}/{max_revisions}). Escalating to human.")
        return END

    instruction = evaluation.revision_instruction
    if instruction and instruction.target_agent == "human":
        logger.warning(f"Quality gate escalated to human: {instruction.reason}. Routing to END.")
        return END

    if instruction and instruction.target_agent == "market_research":
        logger.info(f"Quality gate requested targeted market research: {instruction.reason}.")
        return "market_research"

    if instruction and instruction.target_agent == "campaign_strategist":
        logger.info(f"Quality gate requested strategic revision: {instruction.reason}. Routing to campaign_strategist.")
        return "campaign_strategist"

    logger.info("Quality gate requested content revision. Routing to content_architect for selective repair.")
    return "content_architect"


def create_campaign_graph(
    db_session_factory: Callable[[], AsyncSession] | None = None,
    checkpointer: BaseCheckpointSaver | None = None,
) -> CompiledStateGraph:
    """
    Compile the upgraded Phase 1-6 AgencyOS Campaign Intelligence LangGraph workflow:

    Brand Intelligence
      -> Performance Analysis (conditional sufficiency / cold start)
      -> Strategy Ideation (multiple creative territories + research requests)
      -> Market Trends / Research (hypothesis-driven + provenance validated)
      -> Campaign Strategist (blueprint finalization + rejected territories)
      -> Strategic QA (strategic coherence & differentiation gate)
      -> Human Approval Checkpoint (Co-Pilot interrupt() or Autopilot pass-through)
      -> Content Architect (micro-batched generation & selective repair + diversity check)
      -> Quality Evaluator (Hard Gates + Soft Signals + targeted reinvocation)
      -> END
    """
    session_factory = db_session_factory or AsyncSessionLocal

    workflow = StateGraph(CampaignState)

    bound_brand_node = functools.partial(brand_intelligence_node, db_session_factory=session_factory)
    bound_perf_node = functools.partial(performance_analysis_node, db_session_factory=session_factory)

    workflow.add_node("brand_intelligence", bound_brand_node)
    workflow.add_node("performance_analysis", bound_perf_node)
    workflow.add_node("strategy_ideation", strategy_ideation_node)
    workflow.add_node("market_research", market_research_node)
    workflow.add_node("campaign_strategist", campaign_strategist_node)
    workflow.add_node("strategic_qa", strategic_qa_node)
    workflow.add_node("human_approval", human_approval_node)
    workflow.add_node("content_architect", content_architect_node)
    workflow.add_node("quality_evaluator", quality_evaluator_node)

    # Phase 1: Parallel intelligence gathering (Brand Intelligence + Performance Analysis)
    # before Strategy Initial Ideation
    workflow.add_edge(START, "brand_intelligence")
    workflow.add_edge(START, "performance_analysis")
    workflow.add_edge(["brand_intelligence", "performance_analysis"], "strategy_ideation")
    workflow.add_edge("strategy_ideation", "market_research")
    workflow.add_edge("market_research", "campaign_strategist")
    workflow.add_edge("campaign_strategist", "strategic_qa")

    # Strategic QA gate (controlled reinvocation or proceed to human approval)
    workflow.add_conditional_edges(
        "strategic_qa",
        route_strategic_qa,
        {
            "human_approval": "human_approval",
            "campaign_strategist": "campaign_strategist",
            "strategy_ideation": "strategy_ideation",
            "market_research": "market_research",
        },
    )

    # Human Approval checkpoint (Co-Pilot interrupt / Autopilot)
    workflow.add_conditional_edges(
        "human_approval",
        route_human_approval,
        {
            "content_architect": "content_architect",
            "campaign_strategist": "campaign_strategist",
            END: END,
        },
    )

    # Content generation & Content QA gate
    workflow.add_edge("content_architect", "quality_evaluator")
    workflow.add_conditional_edges(
        "quality_evaluator",
        route_quality_gate,
        {
            "content_architect": "content_architect",
            "campaign_strategist": "campaign_strategist",
            "market_research": "market_research",
            END: END,
        },
    )

    cp = checkpointer or MemorySaver()
    return workflow.compile(checkpointer=cp)


async def run_campaign_pipeline(
    initial_state: CampaignState,
    db_session_factory: Callable[[], AsyncSession] | None = None,
    checkpointer: BaseCheckpointSaver | None = None,
    thread_id: str | None = None,
) -> CampaignState:
    """
    Execute the compiled Campaign Intelligence multi-agent workflow.
    In Co-Pilot mode, pauses at human_approval interrupt() until resumed via
    resume_campaign_pipeline() with the same checkpointer & thread_id.
    """
    state: dict[str, Any] = dict(initial_state)
    state.setdefault("run_id", str(uuid.uuid4()))
    state.setdefault("execution_mode", "copilot")
    state.setdefault("revision_count", 0)
    state.setdefault("max_revisions", 2)
    state.setdefault("context_version", 1)
    state.setdefault("blueprint_version", 1)
    state.setdefault("stage_retry_counts", {})
    state.setdefault("workflow_status", "gathering_intelligence")
    state.setdefault("current_agent", None)
    state.setdefault("human_feedback", None)
    state.setdefault("human_approval_decision", None)
    state.setdefault("blueprint_edits", None)
    state.setdefault("pipeline_agents_executed", [])
    state.setdefault("agent_traces", [])
    state.setdefault("progress_events", [])
    state.setdefault("errors", [])
    state.setdefault("creative_territories", None)
    state.setdefault("strategic_qa_evaluation", None)
    state.setdefault("deliverable_plans", None)
    state.setdefault("quality_evaluation", None)

    graph = create_campaign_graph(
        db_session_factory=db_session_factory,
        checkpointer=checkpointer,
    )

    resolved_thread_id = thread_id or f"campaign-{state.get('campaign_id', uuid.uuid4())}-{state['run_id']}"
    thread_config = {
        "configurable": {
            "thread_id": resolved_thread_id,
        }
    }

    final_state = await graph.ainvoke(state, config=thread_config)
    return final_state  # type: ignore[return-value]


async def resume_campaign_pipeline(
    resume_payload: dict[str, Any],
    thread_id: str,
    checkpointer: BaseCheckpointSaver,
    db_session_factory: Callable[[], AsyncSession] | None = None,
) -> CampaignState:
    """
    Resume a Co-Pilot campaign pipeline paused at human_approval interrupt()
    without re-running upstream Brand/Performance/Ideation/Research nodes.
    """
    graph = create_campaign_graph(
        db_session_factory=db_session_factory,
        checkpointer=checkpointer,
    )
    thread_config = {"configurable": {"thread_id": thread_id}}
    final_state = await graph.ainvoke(Command(resume=resume_payload), config=thread_config)
    return final_state  # type: ignore[return-value]
