from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from langgraph.checkpoint.memory import MemorySaver

from app.campaign_intelligence.agents.content_architect import check_deliverable_diversity
from app.campaign_intelligence.agents.historical_performance import HistoricalPerformanceAgent
from app.campaign_intelligence.agents.market_research import (
    ResearchFindingDraft,
    validate_finding_provenance,
)
from app.campaign_intelligence.agents.quality_evaluator import (
    QualityEvaluatorAgent,
    strategic_qa_node,
)
from app.campaign_intelligence.orchestration.graph import (
    resume_campaign_pipeline,
    route_quality_gate,
    route_strategic_qa,
    run_campaign_pipeline,
)
from app.campaign_intelligence.schemas.brand import (
    BrandContext,
    ContractQuota,
    ProhibitedTerm,
    ToneGuideline,
    VerifiedOffer,
)
from app.campaign_intelligence.schemas.campaign import CampaignBrief
from app.campaign_intelligence.schemas.deliverables import (
    CarouselSlide,
    DeliverablePlan,
    ReelScene,
)
from app.campaign_intelligence.schemas.performance import (
    DataSufficiency,
    FormatPerformanceSummary,
    PerformancePlaybook,
)
from app.campaign_intelligence.schemas.quality import (
    HardGateResult,
    QAEvaluationMode,
    QualityEvaluation,
    QualityFinding,
    RevisionInstruction,
    RevisionRequest,
    SoftSignal,
)
from app.campaign_intelligence.schemas.research import (
    FindingClassification,
    MarketResearchReport,
    ResearchEvidence,
)
from app.campaign_intelligence.schemas.strategy import (
    CampaignStrategy,
    CreativeTerritories,
    CreativeTerritory,
    DeliverableSlot,
    MessagingPillar,
    ResearchRequest,
    StrategicAngle,
)
from app.services.campaign_workflow_bridge import build_campaign_dag_definition


def _make_brief(objective: str = "Drive dinner reservations and signature dish trials") -> CampaignBrief:
    return CampaignBrief(
        client_id=uuid.uuid4(),
        agency_id=uuid.uuid4(),
        period_month=12,
        period_year=2026,
        duration_days=5,
        target_deliverables_count=3,
        objective=objective,
        target_audience=["Urban young professionals aged 25-35"],
        platforms=["instagram"],
        deliverable_preferences=["reel", "carousel"],
        deliverable_requests={"reel": 2, "carousel": 1},
    )


def _make_brand(client_id: uuid.UUID, name: str = "One8 Commune", cold_start: bool = False) -> BrandContext:
    return BrandContext(
        client_id=client_id,
        agency_id=uuid.uuid4(),
        business_name=name,
        industry="Hospitality & Dining",
        brand_voice=["energetic", "communal", "craft-forward"],
        tone_guidelines=ToneGuideline(
            do=["Use sensory culinary details"],
            dont=["Avoid generic superlatives"],
        ),
        prohibited_terms=[
            ProhibitedTerm(term="best in the world"),
            ProhibitedTerm(term="guaranteed"),
        ],
        verified_offers=[] if cold_start else [
            VerifiedOffer(name="Red & White Quinoa Salad", description="Virat's Favourite signature salad", source="confirmed_brand_profile"),
            VerifiedOffer(name="Chicken Keema Cornetto", description="Playful crispy keema appetizer", source="confirmed_brand_profile"),
            VerifiedOffer(name="Crafted Cocktails", description="Signature house bar pours", source="confirmed_brand_profile"),
        ],
        target_audience=["Urban professionals 25-35", "Fitness-oriented diners"],
        contract_quotas=[
            ContractQuota(platform="instagram", deliverable_type="reel", monthly_quantity=2, remaining=2),
            ContractQuota(platform="instagram", deliverable_type="carousel", monthly_quantity=1, remaining=1),
        ],
    )


def _make_territories(include_weak: bool = True) -> CreativeTerritories:
    territories = [
        CreativeTerritory(
            territory_id="T1",
            name="The Last Ten Seconds",
            creative_direction="Sensory kitchen-to-bar finishing moments",
            core_campaign_idea="Film the final 10 seconds of skillet sizzle and bar garnish before plating.",
            central_audience="Urban professionals 25-35",
            audience_motivation_or_pain_point="Want authentic dining energy rather than staged ads.",
            proposed_messaging_angle="Watch dishes go from skillet sizzle to table in ten seconds.",
            emotional_objective="Sensory anticipation",
            differentiation_hypothesis="Focuses on real prep craft rather than generic plated beauty shots.",
            key_assumptions=["Requires tight 3-second audio/visual hook."],
            research_questions=["Do sensory kitchen reels outperform static food photos?"],
        ),
        CreativeTerritory(
            territory_id="T2",
            name="Table Worth Sharing",
            creative_direction="Communal menu pairing guides",
            core_campaign_idea="Carousel menu pairing guides built around shareable signature dishes.",
            central_audience="Social groups & families",
            audience_motivation_or_pain_point="Choosing shareable plates for group dining without decision fatigue.",
            proposed_messaging_angle="The exact 3-item communal order for tonight.",
            emotional_objective="Warmth & belonging",
            differentiation_hypothesis="Structured pairing guide built around shareable signature dishes.",
        ),
    ]
    if include_weak:
        territories.append(
            CreativeTerritory(
                territory_id="T3",
                name="Generic Food Vibes",
                creative_direction="Standard plated photos",
                core_campaign_idea="Posting pretty food photos with trending audio.",
                central_audience="Everyone",
                audience_motivation_or_pain_point="Generic hunger",
                proposed_messaging_angle="Come eat with us",
                emotional_objective="Generic excitement",
                differentiation_hypothesis="Indistinguishable from standard restaurant feeds.",
            )
        )
    return CreativeTerritories(
        territories=territories,
        research_requests=[
            ResearchRequest(territory_id="T1", question="Do sensory kitchen reels outperform static food photos?", priority="high")
        ],
    )


def _make_strategy(brief: CampaignBrief, version: int = 1) -> CampaignStrategy:
    return CampaignStrategy(
        blueprint_version=version,
        context_version=1,
        campaign_theme="Close Enough To Taste",
        primary_objective=brief.objective,
        campaign_positioning="Sensory kitchen craft meets communal dining energy.",
        primary_audience="Urban professionals 25-35",
        secondary_audiences=["Fitness-oriented diners"],
        selected_territory_ids=["T1", "T2"],
        rejected_territories=[
            {"territory_id": "T3", "reason": "Generic aesthetic lacks differentiation and conversion proof."}
        ],
        direction_rationale="T1 + T2 pair sensory reel discovery with save-worthy group pairing carousels.",
        target_audience_definition="Urban professionals 25-35 and fitness-oriented diners",
        platform_distribution_strategy={"instagram": "2 sensory reels + 1 group pairing carousel"},
        budget_allocation={"instagram": 100.0},
        success_benchmarks={"saves_rate": ">4%"},
        pacing_and_cadence="3 deliverables across 5-day sprint",
        strategic_angles=[
            StrategicAngle(
                angle_name="The Last Ten Seconds",
                rationale="Sensory prep clips drive higher saves and table booking intent.",
                target_audience_segment="Urban professionals 25-35",
                aligned_content_pillar="Sensory Craft",
                supporting_evidence=["Red & White Quinoa Salad", "Crafted Cocktails"],
            ),
            StrategicAngle(
                angle_name="Table Worth Sharing",
                rationale="Structured 3-item communal pairing reduces group ordering friction.",
                target_audience_segment="Social groups & families",
                aligned_content_pillar="Communal Table",
                supporting_evidence=["Chicken Keema Cornetto", "Crafted Cocktails"],
            ),
        ],
        messaging_pillars=[
            MessagingPillar(
                pillar_name="Sensory Craft",
                core_message="Hear the sizzle, see the pour, taste the craft.",
                primary_call_to_action="Reserve your table via link in bio",
                target_emotions=["curiosity", "craving"],
            )
        ],
        deliverable_slots=[
            DeliverableSlot(
                slot_index=0,
                planned_day=1,
                deliverable_type="reel",
                target_platform="instagram",
                strategic_angle_ref="The Last Ten Seconds",
                hook_category="pattern_interrupt",
                allowed_proof_points=["Red & White Quinoa Salad"],
                factual_boundary_constraints=["Only reference verified menu items"],
            ),
            DeliverableSlot(
                slot_index=1,
                planned_day=3,
                deliverable_type="reel",
                target_platform="instagram",
                strategic_angle_ref="The Last Ten Seconds",
                hook_category="curiosity_gap",
                allowed_proof_points=["Chicken Keema Cornetto"],
                factual_boundary_constraints=["Keep opening beat anchored to Chicken Keema Cornetto, not bar shakers"],
            ),
            DeliverableSlot(
                slot_index=2,
                planned_day=5,
                deliverable_type="carousel",
                target_platform="instagram",
                strategic_angle_ref="Table Worth Sharing",
                hook_category="contrarian",
                allowed_proof_points=["Crafted Cocktails", "Chicken Keema Cornetto"],
                factual_boundary_constraints=["Keep slide copy concise"],
            ),
        ],
    )


def _make_deliverables(bp_version: int = 1) -> list[DeliverablePlan]:
    return [
        DeliverablePlan(
            slot_index=0,
            planned_day=1,
            deliverable_type="reel",
            platform="instagram",
            strategic_angle="The Last Ten Seconds",
            hook_category="pattern_interrupt",
            title="Skillet to Table: Quinoa Salad",
            primary_hook="Sizzle, pour, garnish: the last ten seconds before it hits your table.",
            core_message_summary="Watch our kitchen pass finish the Red & White Quinoa Salad.",
            caption="Fresh from the pass: Red & White Quinoa Salad finished tableside. #One8Commune #QuinoaSalad",
            call_to_action="Reserve your table tonight via link in bio.",
            parent_blueprint_version=bp_version,
            reel_scenes=[
                ReelScene(
                    scene_number=1,
                    time_range="0:00 - 0:03",
                    visual_action="Macro close-up of warm skillet tossing Red & White Quinoa Salad with steam rising.",
                    on_screen_text="The last 10 seconds before your table.",
                    voiceover_or_audio="Hear that sizzle before the garnish lands.",
                ),
                ReelScene(
                    scene_number=2,
                    time_range="0:03 - 0:10",
                    visual_action="Chef plates the Red & White Quinoa Salad and drizzles house dressing.",
                    on_screen_text="Red & White Quinoa Salad",
                    voiceover_or_audio="Fresh ingredients, bold texture, zero shortcuts.",
                ),
                ReelScene(
                    scene_number=3,
                    time_range="0:10 - 0:15",
                    visual_action="Server places bowl onto communal table with friends cheering.",
                    on_screen_text="Book your table tonight",
                    voiceover_or_audio="Reserve your table at One8 Commune tonight.",
                ),
            ],
        ),
        DeliverablePlan(
            slot_index=1,
            planned_day=3,
            deliverable_type="reel",
            platform="instagram",
            strategic_angle="The Last Ten Seconds",
            hook_category="curiosity_gap",
            title="Inside the Chicken Keema Cornetto",
            primary_hook="Wait until you hear the crunch on this Chicken Keema Cornetto.",
            core_message_summary="Crisp cornetto shell filled with spiced chicken keema.",
            caption="Crisp shell, slow-cooked chicken keema inside. Tag who you'd split this plate with. #One8Commune #KeemaCornetto",
            call_to_action="DM 'TABLE' or tap link in bio to book.",
            parent_blueprint_version=bp_version,
            reel_scenes=[
                ReelScene(
                    scene_number=1,
                    time_range="0:00 - 0:03",
                    visual_action="Close-up bite of crisp Chicken Keema Cornetto cone with ASMR crunch.",
                    on_screen_text="Wait for the crunch.",
                    voiceover_or_audio="One bite and you get why tables order two rounds.",
                ),
                ReelScene(
                    scene_number=2,
                    time_range="0:03 - 0:10",
                    visual_action="Kitchen plating three Chicken Keema Cornettos on slate.",
                    on_screen_text="Spiced chicken keema + crisp cone",
                    voiceover_or_audio="Savory keema packed into a crisp cone.",
                ),
                ReelScene(
                    scene_number=3,
                    time_range="0:10 - 0:15",
                    visual_action="Friends sharing the plate alongside Crafted Cocktails.",
                    on_screen_text="Tap link in bio to book",
                    voiceover_or_audio="Book your table tonight.",
                ),
            ],
        ),
        DeliverablePlan(
            slot_index=2,
            planned_day=5,
            deliverable_type="carousel",
            platform="instagram",
            strategic_angle="Table Worth Sharing",
            hook_category="contrarian",
            title="3 Plates & Pours for Tonight",
            primary_hook="Stop over-ordering: the 3-plate communal order that never misses.",
            core_message_summary="Save this pairing guide for your next dinner group.",
            caption="Save this 3-step communal order for tonight's table: Quinoa Salad, Keema Cornetto, and Crafted Cocktails. #One8Commune",
            call_to_action="Save this guide and book your table.",
            parent_blueprint_version=bp_version,
            carousel_slides=[
                CarouselSlide(
                    slide_number=1,
                    headline="Stop Over-Ordering for the Table",
                    body_copy="Here is the exact 3-item communal order.",
                    visual_layout="Bold editorial title over communal table spread",
                ),
                CarouselSlide(
                    slide_number=2,
                    headline="1. Start Fresh + Crisp",
                    body_copy="Pair Red & White Quinoa Salad with Chicken Keema Cornetto.",
                    visual_layout="Split flatlay of salad and cornetto",
                ),
                CarouselSlide(
                    slide_number=3,
                    headline="2. Add Crafted Cocktails & Book",
                    body_copy="Finish with signature Crafted Cocktails. Reserve via link in bio.",
                    visual_layout="Bar pour close-up with CTA badge",
                ),
            ],
        ),
    ]


# ---------------------------------------------------------------------------
# Scenario 1: New Client Cold Start (Zero Historical Data)
# ---------------------------------------------------------------------------
def test_scenario_1_cold_start_multi_factor_sufficiency():
    brief = _make_brief("Build awareness and bookings for a brand new client")
    agent = HistoricalPerformanceAgent()
    status, reason = agent.assess_data_sufficiency(total_posts=0, format_summaries=[], brief=brief)
    assert status == DataSufficiency.cold_start
    assert "cold_start" in reason

    # Also verify sparse/limited data (<5 posts, low views) is flagged as limited_data
    sparse_summary = [
        FormatPerformanceSummary(
            platform="instagram",
            deliverable_type="reel",
            total_published=2,
            avg_views=120.0,
            avg_likes=5.0,
            avg_comments=1.0,
            avg_shares=0.0,
        )
    ]
    sparse_status, sparse_reason = agent.assess_data_sufficiency(
        total_posts=2, format_summaries=sparse_summary, brief=brief
    )
    assert sparse_status == DataSufficiency.sparse
    assert "limited_data" in sparse_reason


# ---------------------------------------------------------------------------
# Scenario 2: Existing Client with Performance History
# ---------------------------------------------------------------------------
def test_scenario_2_existing_client_sufficient_data():
    brief = _make_brief("Drive dinner reservations")
    agent = HistoricalPerformanceAgent()
    strong_summary = [
        FormatPerformanceSummary(
            platform="instagram",
            deliverable_type="reel",
            total_published=14,
            avg_views=4200.0,
            avg_likes=210.0,
            avg_comments=18.0,
            avg_shares=24.0,
        )
    ]
    status, reason = agent.assess_data_sufficiency(
        total_posts=14, format_summaries=strong_summary, brief=brief
    )
    assert status == DataSufficiency.sufficient
    assert "sufficient_data" in reason


# ---------------------------------------------------------------------------
# Scenario 3: Weak Creative Direction Rejected (Strategic QA + Rejected Territories)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_scenario_3_weak_creative_direction_rejected():
    brief = _make_brief()
    brand = _make_brand(brief.client_id)
    # Build a weak strategy that uses a prohibited term and omits rejected_territories
    weak_strategy = _make_strategy(brief)
    weak_strategy.campaign_theme = "Best in the world dining vibes"  # hits prohibited term
    weak_strategy.rejected_territories = []

    evaluator = QualityEvaluatorAgent()
    qa_res = await evaluator.evaluate_strategy(
        strategy=weak_strategy,
        brief=brief,
        brand_context=brand,
        creative_territories=_make_territories(include_weak=True),
    )

    assert qa_res.evaluation_mode == QAEvaluationMode.strategic
    assert qa_res.revision_required is True
    assert qa_res.is_approved_for_human_review is False
    assert any(not g.passed for g in qa_res.hard_gates)
    assert qa_res.revision_request is not None
    assert qa_res.revision_request.responsible_agent == "campaign_strategist"


# ---------------------------------------------------------------------------
# Scenario 4: Human Approval Pause & Resume (Co-Pilot Mode, No Upstream Re-run)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_scenario_4_copilot_interrupt_and_resume_no_upstream_rerun():
    brief = _make_brief()
    brand = _make_brand(brief.client_id)
    perf = PerformancePlaybook(data_sufficiency=DataSufficiency.cold_start)
    territories = _make_territories()
    research = MarketResearchReport(industry="Hospitality & Dining", confidence_score=0.85)
    strategy = _make_strategy(brief)
    delivs = _make_deliverables()
    qa_pass = QualityEvaluation(
        compliance_score=0.92,
        factual_accuracy_score=0.95,
        strategic_alignment_score=0.90,
        creative_quality_score=0.91,
        is_approved_for_human_review=True,
        revision_required=False,
        evaluated_at="2026-12-09T00:00:00Z",
    )

    call_counts = {"brand": 0, "perf": 0, "ideate": 0, "research": 0, "strat": 0, "content": 0}

    async def fake_brand_run(self, brief, db):
        call_counts["brand"] += 1
        return brand

    async def fake_perf_run(self, brief, db, brand_context=None, **kwargs):
        call_counts["perf"] += 1
        return perf

    async def fake_ideate(self, brief, brand_context=None, performance_playbook=None, **kwargs):
        call_counts["ideate"] += 1
        return territories

    async def fake_research_run(self, brief, brand_context=None, creative_territories=None):
        call_counts["research"] += 1
        return research

    async def fake_strat_run(self, brief, brand_context=None, market_research=None, performance_playbook=None, creative_territories=None, **kwargs):
        call_counts["strat"] += 1
        return strategy

    async def fake_eval_strategy(self, strategy, brief, brand_context=None, market_research=None, creative_territories=None):
        return QualityEvaluation(
            evaluation_mode=QAEvaluationMode.strategic,
            compliance_score=0.90,
            is_approved_for_human_review=True,
            revision_required=False,
            evaluated_at="2026-12-09T00:00:00Z",
        )

    async def fake_content_run(self, strategy, brief, brand_context=None, **kwargs):
        call_counts["content"] += 1
        return delivs

    async def fake_eval_content(self, deliverables, strategy, brief, brand_context=None):
        return qa_pass

    checkpointer = MemorySaver()
    thread_id = f"test-copilot-{uuid.uuid4()}"

    mock_session = MagicMock()
    mock_session.__aenter__ = AsyncMock(return_value=mock_session)
    mock_session.__aexit__ = AsyncMock(return_value=False)

    with (
        patch("app.campaign_intelligence.agents.brand_intelligence.BrandIntelligenceAgent.run", fake_brand_run),
        patch("app.campaign_intelligence.agents.historical_performance.HistoricalPerformanceAgent.run", fake_perf_run),
        patch("app.campaign_intelligence.agents.campaign_strategist.CampaignStrategistAgent.ideate", fake_ideate),
        patch("app.campaign_intelligence.agents.market_research.MarketResearchAgent.run", fake_research_run),
        patch("app.campaign_intelligence.agents.campaign_strategist.CampaignStrategistAgent.run", fake_strat_run),
        patch("app.campaign_intelligence.agents.quality_evaluator.QualityEvaluatorAgent.evaluate_strategy", fake_eval_strategy),
        patch("app.campaign_intelligence.agents.content_architect.ContentArchitectAgent.run", fake_content_run),
        patch("app.campaign_intelligence.agents.quality_evaluator.QualityEvaluatorAgent.evaluate", fake_eval_content),
    ):
        paused_state = await run_campaign_pipeline(
            initial_state={
                "agency_id": brief.agency_id,
                "client_id": brief.client_id,
                "campaign_id": uuid.uuid4(),
                "brief": brief,
                "execution_mode": "copilot",
            },
            db_session_factory=lambda: mock_session,
            checkpointer=checkpointer,
            thread_id=thread_id,
        )

        # Must have paused BEFORE content_architect ran
        assert call_counts["brand"] == 1
        assert call_counts["ideate"] == 1
        assert call_counts["research"] == 1
        assert call_counts["strat"] == 1
        assert call_counts["content"] == 0
        assert "__interrupt__" in paused_state

        # Resume with human approval -> should run content_architect WITHOUT re-running upstream nodes
        resumed_state = await resume_campaign_pipeline(
            resume_payload={"decision": "approved"},
            thread_id=thread_id,
            checkpointer=checkpointer,
            db_session_factory=lambda: mock_session,
        )

        assert call_counts["brand"] == 1
        assert call_counts["perf"] == 1
        assert call_counts["ideate"] == 1
        assert call_counts["research"] == 1
        assert call_counts["strat"] == 1
        assert call_counts["content"] == 1
        assert len(resumed_state["deliverable_plans"]) == 3


# ---------------------------------------------------------------------------
# Scenario 5: Autopilot Execution
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_scenario_5_autopilot_mode_runs_end_to_end():
    brief = _make_brief()
    brand = _make_brand(brief.client_id)
    perf = PerformancePlaybook(data_sufficiency=DataSufficiency.sufficient)
    territories = _make_territories()
    research = MarketResearchReport(industry="Hospitality & Dining", confidence_score=0.9)
    strategy = _make_strategy(brief)
    delivs = _make_deliverables()
    qa_pass = QualityEvaluation(
        compliance_score=0.93,
        is_approved_for_human_review=True,
        revision_required=False,
        evaluated_at="2026-12-09T00:00:00Z",
    )

    mock_session = MagicMock()
    mock_session.__aenter__ = AsyncMock(return_value=mock_session)
    mock_session.__aexit__ = AsyncMock(return_value=False)

    with (
        patch("app.campaign_intelligence.agents.brand_intelligence.BrandIntelligenceAgent.run", AsyncMock(return_value=brand)),
        patch("app.campaign_intelligence.agents.historical_performance.HistoricalPerformanceAgent.run", AsyncMock(return_value=perf)),
        patch("app.campaign_intelligence.agents.campaign_strategist.CampaignStrategistAgent.ideate", AsyncMock(return_value=territories)),
        patch("app.campaign_intelligence.agents.market_research.MarketResearchAgent.run", AsyncMock(return_value=research)),
        patch("app.campaign_intelligence.agents.campaign_strategist.CampaignStrategistAgent.run", AsyncMock(return_value=strategy)),
        patch("app.campaign_intelligence.agents.quality_evaluator.QualityEvaluatorAgent.evaluate_strategy", AsyncMock(return_value=qa_pass)),
        patch("app.campaign_intelligence.agents.content_architect.ContentArchitectAgent.run", AsyncMock(return_value=delivs)),
        patch("app.campaign_intelligence.agents.quality_evaluator.QualityEvaluatorAgent.evaluate", AsyncMock(return_value=qa_pass)),
    ):
        final_state = await run_campaign_pipeline(
            initial_state={
                "agency_id": brief.agency_id,
                "client_id": brief.client_id,
                "campaign_id": uuid.uuid4(),
                "brief": brief,
                "execution_mode": "autopilot",
            },
            db_session_factory=lambda: mock_session,
        )

    assert "__interrupt__" not in final_state
    assert final_state["human_approval_decision"] == "approved"
    assert len(final_state["deliverable_plans"]) == 3

    # Also verify DAG builder sets autopilot approval task to system_deterministic with agent_identifier=None (satisfies chk_task_assignee_integrity)
    dag_tasks, _ = build_campaign_dag_definition(brief, execution_mode="autopilot")
    human_task = next(t for t in dag_tasks if t["task_key"] == "human_strategy_approval")
    assert human_task["task_kind"].value == "system_deterministic"
    assert human_task["assignee_type"].value == "system"
    assert human_task["agent_identifier"] is None


# ---------------------------------------------------------------------------
# Scenario 6: Single Deliverable Failure & Post-Repair Diversity Check
# ---------------------------------------------------------------------------
def test_scenario_6_single_deliverable_diversity_check():
    delivs = _make_deliverables()
    # Force repaired deliverable slot 1 to collide with passing slot 0 hook & opening
    delivs[1].primary_hook = delivs[0].primary_hook
    delivs[1].reel_scenes[0].visual_action = delivs[0].reel_scenes[0].visual_action

    checked = check_deliverable_diversity(delivs, repaired_indices={1})
    # Passing slot 0 must stay untouched; repaired slot 1 must be differentiated
    assert checked[0].primary_hook == "Sizzle, pour, garnish: the last ten seconds before it hits your table."
    assert checked[1].primary_hook != checked[0].primary_hook
    assert checked[1].reel_scenes[0].visual_action != checked[0].reel_scenes[0].visual_action


# ---------------------------------------------------------------------------
# Scenario 7: Campaign Blueprint Edit -> Downstream Stale Deliverables
# ---------------------------------------------------------------------------
def test_scenario_7_blueprint_edit_marks_stale_deliverables():
    bp_v1_delivs = _make_deliverables(bp_version=1)
    assert all(d.parent_blueprint_version == 1 for d in bp_v1_delivs)
    assert all(d.artifact_status == "active" for d in bp_v1_delivs)

    # Simulate blueprint version bump from v1 -> v2 (e.g. PATCH /blueprint)
    new_bp_version = 2
    for d in bp_v1_delivs:
        if d.parent_blueprint_version < new_bp_version:
            d.artifact_status = "stale"
    assert all(d.artifact_status == "stale" for d in bp_v1_delivs)

    # Selective regeneration updates only regenerated item to v2 active while leaving unregenerated items stale
    bp_v1_delivs[0].parent_blueprint_version = new_bp_version
    bp_v1_delivs[0].artifact_status = "active"
    assert bp_v1_delivs[0].artifact_status == "active"
    assert bp_v1_delivs[1].artifact_status == "stale"


# ---------------------------------------------------------------------------
# Scenario 8: Repeated QA Failure (Circuit Breaker -> Human Escalation)
# ---------------------------------------------------------------------------
def test_scenario_8_repeated_qa_failure_circuit_breaker():
    failing_eval = QualityEvaluation(
        compliance_score=0.48,
        is_approved_for_human_review=False,
        revision_required=True,
        revision_instruction=RevisionInstruction(
            target_agent="content_architect",
            reason="Repeated failure",
            instructions=["Fix hook"],
        ),
        evaluated_at="2026-12-09T00:00:00Z",
    )

    # At max_revisions=2, route_quality_gate must stop looping and return __end__ (escalate)
    route = route_quality_gate({
        "quality_evaluation": failing_eval,
        "revision_count": 2,
        "max_revisions": 2,
    })
    assert route == "__end__"

    # Strategic QA circuit breaker at stage_retry_counts['strategic_qa'] == 2 routes to human_approval
    strat_route = route_strategic_qa({
        "strategic_qa_evaluation": failing_eval,
        "stage_retry_counts": {"strategic_qa": 2},
        "max_revisions": 2,
    })
    assert strat_route == "human_approval"


# ---------------------------------------------------------------------------
# Scenario 9: Unverified Research Claim -> Provenance Validation Downgrades
# ---------------------------------------------------------------------------
def test_scenario_9_research_provenance_validation():
    retrieved_evidence = [
        ResearchEvidence(
            source_title="Instagram Reels Bench 2026",
            source_url="https://example.com/reels-report",
            publisher="Industry Bench",
            excerpt="Short sensory reels see higher completion rates.",
            key_takeaway="Sensory reels outperform static food shots.",
            relevance_score=0.9,
        )
    ]
    drafts = [
        # Validated verified finding
        ResearchFindingDraft(
            claim="Short sensory reels drive higher completion rates.",
            evidence_type="verified",
            source_url="https://example.com/reels-report",
            confidence=0.9,
        ),
        # Unverified model claim pretending to be verified with a fabricated URL
        ResearchFindingDraft(
            claim="87% of Mumbai diners book solely via carousel DMs.",
            evidence_type="verified",
            source_url="https://fake-hallucinated-url.example/stat",
            confidence=0.45,
        ),
    ]

    validated = validate_finding_provenance(drafts, retrieved_evidence)
    assert validated[0].evidence_type == FindingClassification.verified
    assert validated[0].provenance_validated is True
    assert validated[0].source_url == "https://example.com/reels-report"

    # Fabricated URL must be stripped and claim downgraded from 'verified'
    assert validated[1].evidence_type == FindingClassification.hypothesis
    assert validated[1].provenance_validated is False
    assert validated[1].source_url is None


# ---------------------------------------------------------------------------
# Scenario 10: One8 Commune Regression Comparison (Coherence, Copy, Provenance, Diversity)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_scenario_10_one8_commune_regression_quality():
    brief = _make_brief()
    brand = _make_brand(brief.client_id, name="One8 Commune")
    strategy = _make_strategy(brief)
    deliverables = _make_deliverables()

    # Check every deliverable has caption + hashtags + CTA + distinct hooks + no banned terms
    hooks = [d.primary_hook for d in deliverables]
    assert len(set(hooks)) == len(hooks)
    for d in deliverables:
        assert d.caption and "#" in d.caption
        assert d.call_to_action
        assert "best in the world" not in (d.caption + d.primary_hook).lower()

    # Deliverable 1 (Chicken Keema Cornetto) must stay anchored to its hero dish in scene 1
    assert "chicken keema cornetto" in deliverables[1].reel_scenes[0].visual_action.lower()
    assert "shaker" not in deliverables[1].reel_scenes[0].visual_action.lower()

    # Strategic QA node evaluates and approves valid One8 Commune strategy cleanly
    qa_state = await strategic_qa_node({
        "campaign_strategy": strategy,
        "brief": brief,
        "brand_context": brand,
        "creative_territories": _make_territories(),
        "stage_retry_counts": {},
    })
    assert qa_state["strategic_qa_evaluation"].is_approved_for_human_review is True
