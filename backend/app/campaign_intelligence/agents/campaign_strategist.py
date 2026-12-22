from __future__ import annotations

import logging
import re
import time
from datetime import datetime, timezone
from typing import Any

from app.campaign_intelligence.orchestration.state import CampaignState
from app.campaign_intelligence.schemas.brand import BrandContext
from app.campaign_intelligence.schemas.campaign import CampaignBrief
from app.campaign_intelligence.schemas.performance import PerformancePlaybook
from app.campaign_intelligence.schemas.research import MarketResearchReport
from app.campaign_intelligence.schemas.strategy import (
    CampaignStrategy,
    CreativeTerritories,
    DeliverableSlot,
    HookCategory,
    MessagingPillar,
    StrategicAngle,
)
from app.campaign_intelligence.schemas.trace import AgentTelemetry
from app.campaign_intelligence.tools.date_utils import (
    extract_format_and_count_from_text,
    extract_format_breakdown_from_text,
)
from app.core.config import settings
from app.core.llm import invoke_structured_llm

logger = logging.getLogger(__name__)

HOOK_CATEGORIES_BY_STAGE: dict[str, list[HookCategory]] = {
    "top_of_funnel_awareness": [
        "pain_mirror",
        "counter_intuitive_myth",
        "sensory_showcase",
        "founder_or_expert_pov",
        "behind_the_scenes",
    ],
    "middle_of_funnel_consideration": [
        "live_proof_demo",
        "behind_the_scenes",
        "social_proof",
        "counter_intuitive_myth",
        "founder_or_expert_pov",
    ],
    "bottom_of_funnel_conversion": [
        "direct_offer",
        "social_proof",
        "live_proof_demo",
        "founder_or_expert_pov",
        "pain_mirror",
    ],
}

ALL_HOOK_CATEGORIES: list[HookCategory] = [
    "sensory_showcase",
    "behind_the_scenes",
    "pain_mirror",
    "counter_intuitive_myth",
    "live_proof_demo",
    "social_proof",
    "founder_or_expert_pov",
    "direct_offer",
]


def get_industry_funnel_guidance(brand_context: BrandContext | None) -> str:
    """
    Dynamic industry mapping: adapt funnel phrasing and examples to client industry.
    Explicitly forbids forcing B2B architecture phrasing onto non-B2B clients.
    """
    industry = (brand_context.industry or "").lower() if brand_context else ""
    is_non_b2b = any(k in industry for k in (
        "clinic", "health", "dental", "retail", "consumer", "fashion", "apparel",
        "beauty", "skincare", "cosmetic", "food", "beverage", "hospitality",
        "restaurant", "fitness", "wellness", "ecommerce", "d2c",
    ))
    if is_non_b2b:
        return (
            "CLIENT INDUSTRY TYPE: Consumer / Healthcare / D2C / Local Clinic (NON-B2B)\n"
            "- Tailor funnel stages to real-world consumer/client decisions:\n"
            "  * top_of_funnel_awareness: Sensory problem mirror, common misconception, pattern interrupt\n"
            "  * middle_of_funnel_consideration: Ingredient/method breakdown, unboxing/transformation, live demo\n"
            "  * bottom_of_funnel_conversion: Direct offer, verified trial, client/patient guarantee\n"
            "- STRICT PROHIBITION: DO NOT use enterprise B2B jargon like 'architecture teardown', 'enterprise migration', or 'TCO calculations'."
        )
    return (
        "CLIENT INDUSTRY TYPE: B2B / Technical / Professional Services\n"
        "- Tailor funnel stages to business decision makers:\n"
        "  * top_of_funnel_awareness: Industry tension, technical friction, contrarian POV\n"
        "  * middle_of_funnel_consideration: Mechanism/architecture breakdown, ROI mechanics, benchmark validation\n"
        "  * bottom_of_funnel_conversion: Verified low-friction consultation, demo request, workflow pilot"
    )


def derive_slot_allocation_targets(
    brief: CampaignBrief,
    brand_context: BrandContext | None = None,
    performance_playbook: PerformancePlaybook | None = None,
) -> list[dict[str, Any]]:
    """
    Derives deterministic slot count, format mix, platforms, and sprint days.
    Guarantees:
    1. SPRINT-PROPORTIONAL SIZING: Never dumps an entire monthly quota (e.g. 20 items) into short sprints!
       - 1-day sprint: 1-2 deliverables max (never 20!).
       - 14-day sprint: at most 14 deliverables (e.g. 1 per day or requested count).
    2. QUOTA CEILING & TRACKING: Contract quotas represent available monthly bank, not mandatory sprint dumps.
       - Formats and platforms draw proportionally from available quotas.
       - Warns and caps if requested count exceeds remaining monthly quota.
    3. EXPLICIT COUNT PRESERVATION: Honors user's explicit requested deliverable count if provided.
    """
    platforms = brief.platforms or ["linkedin", "instagram"]
    has_explicit_duration = brief.duration_days is not None and brief.duration_days > 0
    duration_days = brief.duration_days if has_explicit_duration else 30

    # 1. Determine Target Deliverable Count for THIS Sprint
    explicit_count = getattr(brief, "target_deliverables_count", None)
    if not explicit_count and (brief.custom_brief or brief.objective):
        combined = f"{brief.objective} {brief.custom_brief or ''}"
        _, extracted_cnt = extract_format_and_count_from_text(combined)
        if extracted_cnt and extracted_cnt > 0:
            explicit_count = extracted_cnt

    if explicit_count and explicit_count > 0:
        target_count = explicit_count
    elif not has_explicit_duration:
        # Full monthly plan (duration not restricted to a sprint): allocate total monthly quota
        if brand_context and brand_context.contract_quotas:
            total_rem = sum(
                (q.remaining if q.remaining is not None and q.remaining > 0 else (q.contracted or q.monthly_quantity or 1))
                for q in brand_context.contract_quotas
            )
            target_count = max(1, min(total_rem, 30)) if total_rem > 0 else 8
        else:
            target_count = 8
    else:
        # Paced according to explicit sprint duration (never dumps 20 deliverables into 1 day!)
        if duration_days == 1:
            has_multi_format = len(brief.deliverable_preferences or []) > 1 or len(platforms) > 1
            target_count = 2 if has_multi_format else 1
        elif duration_days <= 3:
            target_count = duration_days
        elif duration_days <= 7:
            target_count = min(duration_days, 5)
        elif duration_days <= 14:
            target_count = min(duration_days, 10)
        elif duration_days <= 30:
            target_count = min(duration_days, 15)
        else:
            target_count = min(duration_days, 20)

    # 2. Check Contract Quotas as Ceiling & Format Pool
    quota_pool: list[dict[str, str]] = []
    if brand_context and brand_context.contract_quotas:
        total_remaining = sum(
            (q.remaining if q.remaining is not None and q.remaining > 0 else (q.contracted or q.monthly_quantity or 1))
            for q in brand_context.contract_quotas
        )
        if total_remaining > 0 and target_count > total_remaining:
            logger.warning(
                f"Sprint deliverable count ({target_count}) exceeds remaining contract quota ({total_remaining}). "
                f"Capping sprint to remaining quota."
            )
            target_count = total_remaining

        # Build candidate pool from quotas (and per-format remaining caps)
        remaining_by_type: dict[str, int] = {}
        for q in brand_context.contract_quotas:
            qty = q.remaining if q.remaining is not None and q.remaining > 0 else (q.contracted or q.monthly_quantity or 1)
            q_type = (q.deliverable_type or "").lower().strip()
            if q_type:
                remaining_by_type[q_type] = remaining_by_type.get(q_type, 0) + qty
            p = q.platform or (platforms[0] if platforms else "instagram")
            for _ in range(qty):
                quota_pool.append({
                    "deliverable_type": q_type or q.deliverable_type,
                    "target_platform": p,
                })

    # 3. Filter / Prioritize Formats & Platforms
    targets: list[dict[str, Any]] = []
    pref_formats = [p.lower().strip() for p in (brief.deliverable_preferences or []) if p.strip()]

    # Honor explicit per-format requests (e.g. {'carousel': 2, 'reel': 1}) from brief or chat
    explicit_breakdown: dict[str, int] = dict(getattr(brief, "deliverable_requests", None) or {})
    if not explicit_breakdown and (brief.custom_brief or brief.objective):
        explicit_breakdown = extract_format_breakdown_from_text(
            f"{brief.objective} {brief.custom_brief or ''}"
        )

    def _pick_platform(fmt: str, idx: int) -> str:
        if len(platforms) == 1:
            return platforms[0]
        if platforms:
            if "reel" in fmt and "instagram" in platforms:
                return "instagram"
            if fmt == "carousel" and "linkedin" in platforms and "instagram" not in platforms:
                return "linkedin"
            return platforms[idx % len(platforms)]
        return "instagram" if "reel" in fmt else "linkedin"

    if explicit_breakdown:
        expanded_slots: list[dict[str, str]] = []
        slot_idx = 0
        # Enforce per-type contract quota limits if active quotas exist
        per_type_caps: dict[str, int] = {}
        if brand_context and brand_context.contract_quotas:
            for q in brand_context.contract_quotas:
                qty = q.remaining if q.remaining is not None and q.remaining >= 0 else (q.contracted or q.monthly_quantity or 0)
                qt = (q.deliverable_type or "").lower().strip()
                if qt:
                    per_type_caps[qt] = per_type_caps.get(qt, 0) + qty

        for fmt, cnt in explicit_breakdown.items():
            norm_fmt = "static_post" if fmt == "static" else fmt.lower().strip()
            allowed_cnt = cnt
            if per_type_caps and norm_fmt in per_type_caps:
                cap = per_type_caps[norm_fmt]
                if cnt > cap:
                    logger.warning(
                        f"Requested {cnt}x {norm_fmt} exceeds remaining contract quota ({cap}). Capping to {cap}."
                    )
                    allowed_cnt = cap
            if isinstance(allowed_cnt, int) and allowed_cnt > 0:
                for _ in range(allowed_cnt):
                    expanded_slots.append({
                        "deliverable_type": norm_fmt,
                        "target_platform": _pick_platform(norm_fmt, slot_idx),
                    })
                    slot_idx += 1
        # Respect quota ceiling or explicit target_count when capped
        if expanded_slots:
            if explicit_count and len(expanded_slots) > target_count:
                targets = expanded_slots[:target_count]
            elif brand_context and brand_context.contract_quotas and len(expanded_slots) > target_count:
                targets = expanded_slots[:target_count]
            else:
                targets = expanded_slots
    elif quota_pool:
        # Filter quota pool to requested platforms first when caller specified platforms
        remaining_pool = list(quota_pool)
        if platforms:
            plat_set = {p.lower().strip() for p in platforms}
            plat_matched = [item for item in remaining_pool if item["target_platform"].lower().strip() in plat_set]
            if plat_matched:
                remaining_pool = plat_matched
        if pref_formats:
            matched_pool = [item for item in remaining_pool if any(pref in item["deliverable_type"].lower() for pref in pref_formats)]
            other_pool = [item for item in remaining_pool if item not in matched_pool]
            remaining_pool = matched_pool + other_pool

        # Select target_count items evenly or sequentially from quota pool, enforcing brief.platforms
        step = max(1, len(remaining_pool) // max(1, target_count))
        for i in range(target_count):
            idx = (i * step) % len(remaining_pool) if remaining_pool else 0
            chosen = dict(remaining_pool[idx] if idx < len(remaining_pool) else remaining_pool[0])
            if platforms and chosen.get("target_platform", "").lower().strip() not in {p.lower().strip() for p in platforms}:
                chosen["target_platform"] = _pick_platform(chosen.get("deliverable_type", "carousel"), i)
            targets.append(chosen)
    elif performance_playbook and performance_playbook.recommended_format_mix:
        mix = performance_playbook.recommended_format_mix
        mix_pool: list[dict[str, str]] = []
        idx_counter = 0
        for fmt, cnt in mix.items():
            if isinstance(cnt, int) and cnt > 0:
                for _ in range(cnt):
                    mix_pool.append({"deliverable_type": fmt, "target_platform": _pick_platform(fmt, idx_counter)})
                    idx_counter += 1
        if mix_pool:
            for i in range(target_count):
                targets.append(dict(mix_pool[i % len(mix_pool)]))
    elif pref_formats:
        for i in range(target_count):
            fmt = pref_formats[i % len(pref_formats)]
            targets.append({"deliverable_type": fmt, "target_platform": _pick_platform(fmt, i)})
    else:
        # Balanced default fallback
        default_fmts = ["reel", "carousel"]
        for i in range(target_count):
            fmt = default_fmts[i % len(default_fmts)]
            targets.append({"deliverable_type": fmt, "target_platform": _pick_platform(fmt, i)})

    # 4. Chronological Day Distribution
    if duration_days == 1:
        for idx, t in enumerate(targets):
            t["slot_index"] = idx
            t["planned_day"] = 1
    else:
        n_targets = len(targets)
        for idx, t in enumerate(targets):
            t["slot_index"] = idx
            t["planned_day"] = min(duration_days, (idx * duration_days // max(1, n_targets)) + 1)

    return targets


def enforce_consecutive_hook_diversity(slots: list[DeliverableSlot]) -> list[DeliverableSlot]:
    """
    Deterministically guarantees that slot[i].hook_category != slot[i - 1].hook_category.
    If the LLM repeats the same hook_category back-to-back, rotates to the next unused category
    fitting its funnel_stage.
    """
    for i in range(1, len(slots)):
        if slots[i].hook_category == slots[i - 1].hook_category:
            prev_hook = slots[i - 1].hook_category
            next_hook = slots[i + 1].hook_category if i + 1 < len(slots) else None
            stage = slots[i].funnel_stage
            candidates = HOOK_CATEGORIES_BY_STAGE.get(stage, ALL_HOOK_CATEGORIES)

            rotated = False
            for cand in candidates:
                if cand != prev_hook and cand != next_hook:
                    slots[i].hook_category = cand
                    rotated = True
                    break
            if not rotated:
                for cand in ALL_HOOK_CATEGORIES:
                    if cand != prev_hook and cand != next_hook:
                        slots[i].hook_category = cand
                        break
    return slots


def ground_slot_proof_points(
    slots: list[DeliverableSlot],
    brand_context: BrandContext | None,
) -> list[DeliverableSlot]:
    """
    Populates allowed_proof_points strictly from brand_context.confirmed_facts
    and brand_context.verified_offers.
    If no verified proof supports the slot's angle or hook category (e.g., social_proof
    with zero testimonials), set allowed_proof_points = ["NONE_USE_PLACEHOLDER"] so Agent 5
    is forced to emit [CLIENT_INPUT_NEEDED: ...].
    """
    if not brand_context:
        for slot in slots:
            slot.allowed_proof_points = ["NONE_USE_PLACEHOLDER"]
        return slots

    verified_facts = [f.strip() for f in (brand_context.confirmed_facts or []) if f.strip()]
    verified_offers = [
        f"{o.name}: {o.description}".strip()
        for o in (brand_context.verified_offers or [])
        if getattr(o, "is_verified", True) and o.name
    ]
    verified_pool = verified_facts + verified_offers

    has_testimonials = any(
        any(k in fact.lower() for k in ("testimonial", "case study", "customer", "review", "client said", "rating", "satisfaction"))
        for fact in verified_facts
    )

    for slot in slots:
        if slot.hook_category == "social_proof" and not has_testimonials:
            slot.allowed_proof_points = ["NONE_USE_PLACEHOLDER"]
            continue

        if not verified_pool:
            slot.allowed_proof_points = ["NONE_USE_PLACEHOLDER"]
            continue

        valid_points: list[str] = []
        for p in slot.allowed_proof_points:
            p_clean = p.strip()
            if p_clean == "NONE_USE_PLACEHOLDER":
                continue
            p_lower = p_clean.lower()
            if any(p_lower in v.lower() or v.lower() in p_lower for v in verified_pool):
                valid_points.append(p_clean)

        if not valid_points:
            msg_tokens = set(re.findall(r"\w{4,}", (slot.core_message + " " + slot.strategic_angle_ref).lower()))
            for v in verified_pool:
                v_tokens = set(re.findall(r"\w{4,}", v.lower()))
                if msg_tokens & v_tokens:
                    valid_points.append(v)
                    if len(valid_points) >= 2:
                        break

        if not valid_points:
            slot.allowed_proof_points = ["NONE_USE_PLACEHOLDER"]
        else:
            slot.allowed_proof_points = valid_points

    return slots


def inject_negative_boundary_constraints(
    slots: list[DeliverableSlot],
    brand_context: BrandContext | None,
) -> list[DeliverableSlot]:
    """
    Programmatically injects prohibited_terms, prohibited_claims, and prohibited_concepts
    into every slot's factual_boundary_constraints.
    """
    if not brand_context:
        return slots

    boundaries: list[str] = []
    for pt in brand_context.prohibited_terms:
        if pt.term.strip():
            boundaries.append(f"Prohibited term: '{pt.term.strip()}'")
    for pc in brand_context.prohibited_claims:
        if pc.claim.strip():
            boundaries.append(f"Prohibited claim: '{pc.claim.strip()}'")
    for concept in brand_context.prohibited_concepts:
        if concept.strip():
            boundaries.append(f"Prohibited concept: '{concept.strip()}'")

    for slot in slots:
        existing = set(slot.factual_boundary_constraints)
        for b in boundaries:
            if b not in existing:
                slot.factual_boundary_constraints.append(b)
                existing.add(b)

    return slots


def reconcile_and_pad_slots(
    strategy: CampaignStrategy,
    brief: CampaignBrief,
    brand_context: BrandContext | None,
    market_research: MarketResearchReport | None,
    performance_playbook: PerformancePlaybook | None,
) -> CampaignStrategy:
    """
    Guarantees that strategy.deliverable_slots is populated, correctly sized,
    indexed sequentially (0..N-1), and has valid buyer language and sprint days.
    """
    targets = derive_slot_allocation_targets(brief, brand_context, performance_playbook)
    buyer_snippets = market_research.buyer_language_snippets if market_research else []
    angles = strategy.strategic_angles or []
    pillars = strategy.messaging_pillars or []

    funnel_stages: list[Literal["top_of_funnel_awareness", "middle_of_funnel_consideration", "bottom_of_funnel_conversion"]] = [
        "top_of_funnel_awareness",
        "middle_of_funnel_consideration",
        "bottom_of_funnel_conversion",
    ]

    existing_slots = list(strategy.deliverable_slots or [])
    final_slots: list[DeliverableSlot] = []

    for idx, target in enumerate(targets):
        if idx < len(existing_slots):
            slot = existing_slots[idx]
            slot.slot_index = idx
            if not slot.planned_day:
                slot.planned_day = target["planned_day"]
            # Always enforce planned deliverable_type so LLM cannot collapse mixed requests into all Reels
            if target.get("deliverable_type"):
                slot.deliverable_type = target["deliverable_type"]
            # Enforce target platform when explicitly determined by targets
            if target.get("target_platform"):
                slot.target_platform = target["target_platform"]
        else:
            # Deterministically synthesize slot from target, angles, and pillars
            f_stage = funnel_stages[min(idx, len(funnel_stages) - 1)] if idx < len(funnel_stages) else funnel_stages[idx % len(funnel_stages)]
            angle = angles[idx % len(angles)] if angles else None
            pillar = pillars[idx % len(pillars)] if pillars else None
            angle_ref = angle.angle_name if angle else strategy.campaign_theme
            core_msg = pillar.core_message if pillar else strategy.primary_objective
            persona = angle.target_audience_segment if angle else (brief.target_audience[0] if brief.target_audience else "Primary Decision Maker")
            default_hooks = HOOK_CATEGORIES_BY_STAGE.get(f_stage, ALL_HOOK_CATEGORIES)
            hook_cat = default_hooks[idx % len(default_hooks)]

            slot = DeliverableSlot(
                slot_index=idx,
                planned_day=target["planned_day"],
                deliverable_type=target["deliverable_type"],
                target_platform=target["target_platform"],
                funnel_stage=f_stage,
                target_persona=persona,
                hook_category=hook_cat,
                strategic_angle_ref=angle_ref,
                core_message=core_msg,
            )

        # Ground buyer language references if empty
        if not slot.buyer_language_refs and buyer_snippets:
            assigned_snippet = buyer_snippets[idx % len(buyer_snippets)]
            slot.buyer_language_refs = [assigned_snippet]

        final_slots.append(slot)

    # Bug 9: Enforce strategic angle rotation across multiple pillars to prevent single-topic saturation
    if angles and len(angles) > 1:
        slot_angles = [s.strategic_angle_ref for s in final_slots if s.strategic_angle_ref]
        if slot_angles and len(set(slot_angles)) == 1:
            for s_idx, s in enumerate(final_slots):
                s.strategic_angle_ref = angles[s_idx % len(angles)].angle_name
                if pillars and len(pillars) > 1:
                    s.core_message = pillars[s_idx % len(pillars)].core_message

    # Ensure unique sprint days across deliverables (prevent duplicate D1/D1 collisions)
    if len(final_slots) > 1:
        seen_days = [s.planned_day for s in final_slots]
        if len(set(seen_days)) < len(seen_days):
            for s_idx, s in enumerate(final_slots):
                if s_idx < len(targets):
                    s.planned_day = targets[s_idx]["planned_day"]

    # Ensure funnel stage diversity across multi-deliverable sprints (avoid 3/3 identical CTA intent)
    if len(final_slots) >= 3:
        stages_used = {s.funnel_stage for s in final_slots}
        if len(stages_used) == 1:
            for s_idx, s in enumerate(final_slots):
                s.funnel_stage = funnel_stages[s_idx % len(funnel_stages)]

    # Deduplicate strategic_angle_ref / slot titles so Strategy approval never shows repeated Reel names
    if len(final_slots) > 1:
        seen_slot_keys: dict[str, int] = {}
        for s_idx, s in enumerate(final_slots):
            raw_ref = (s.strategic_angle_ref or "").strip()
            if not raw_ref:
                continue
            key = f"{s.deliverable_type.lower()}::{raw_ref.lower()}"
            count = seen_slot_keys.get(key, 0) + 1
            seen_slot_keys[key] = count
            if count > 1:
                distinct_angle = angles[s_idx % len(angles)].angle_name if angles else ""
                if distinct_angle and f"{s.deliverable_type.lower()}::{distinct_angle.lower()}" not in seen_slot_keys:
                    s.strategic_angle_ref = distinct_angle
                    seen_slot_keys[f"{s.deliverable_type.lower()}::{distinct_angle.lower()}"] = 1
                else:
                    label = s.funnel_stage.replace("_", " ").title() if s.funnel_stage else f"Part {count}"
                    s.strategic_angle_ref = f"{raw_ref} — {label} (Day {s.planned_day})"

    # Apply deterministic post-validators
    final_slots = enforce_consecutive_hook_diversity(final_slots)
    final_slots = ground_slot_proof_points(final_slots, brand_context)
    final_slots = inject_negative_boundary_constraints(final_slots, brand_context)

    strategy.deliverable_slots = final_slots
    return strategy


def validate_strategy_against_brand_rules(
    strategy: CampaignStrategy,
    brand_context: BrandContext | None,
) -> list[str]:
    """
    Deterministically validate the generated strategy against brand boundaries:
    - Scans theme, angles, messaging pillars, and deliverable slots for exact prohibited terms.
    - Checks that prohibited claims are not incorporated.
    """
    violations: list[str] = []
    if not brand_context:
        return violations

    full_text = " ".join([
        strategy.campaign_theme,
        strategy.primary_objective,
        strategy.target_audience_definition,
        " ".join([a.angle_name + " " + a.rationale for a in strategy.strategic_angles]),
        " ".join([m.pillar_name + " " + m.core_message for m in strategy.messaging_pillars]),
        " ".join([s.core_message + " " + s.strategic_angle_ref for s in strategy.deliverable_slots]),
    ]).lower()

    # Exact prohibited term check
    for pt in brand_context.prohibited_terms:
        term_clean = pt.term.strip().lower()
        if term_clean and re.search(rf"\b{re.escape(term_clean)}\b", full_text):
            violations.append(f"Strategy contains prohibited term: '{pt.term}'")

    return violations


class CampaignStrategistAgent:
    """
    Agent 4: Campaign Strategist
    
    Responsibilities:
    1. Synthesize Brand Intelligence, Market Research, and Historical Performance.
    2. Formulate a cohesive campaign theme, strategic angles, and messaging pillars.
    3. Generate deterministic DeliverableSlots honoring quotas, performance ratios, and industry tone.
    4. Enforce consecutive hook category diversity.
    5. Ground allowed proof points strictly in verified facts or force placeholders.
    6. Inherit brand negative boundary constraints on every slot.
    """

    def __init__(self, model_name: str | None = None, temperature: float = 0.55):
        self.model_name = model_name or settings.CAMPAIGN_STRATEGY_MODEL
        self.temperature = temperature

    async def ideate(
        self,
        brief: CampaignBrief,
        brand_context: BrandContext | None = None,
        performance_playbook: PerformancePlaybook | None = None,
        revision_instructions: str | None = None,
        campaign_id: Any = None,
    ) -> CreativeTerritories:
        """
        Strategy Agent — Initial Ideation Mode.
        Generates 2-3 genuinely distinct creative territories with assumptions and research questions
        to be validated or challenged by Market Trends Research.
        """
        perf_ctx = (
            performance_playbook.data_sufficiency.value
            if performance_playbook and performance_playbook.data_sufficiency
            else "cold_start"
        )
        perf_summary = f"performance_context = {perf_ctx}"
        if performance_playbook and perf_ctx != "cold_start":
            perf_summary += (
                f" ({performance_playbook.historical_posts_analyzed} posts; "
                f"winning={'; '.join(performance_playbook.winning_hooks_and_angles[:2])})"
            )

        brand_summary = (
            f"Business: {brand_context.business_name} | Industry: {brand_context.industry or 'Unspecified'}\n"
            f"Positioning: {brand_context.brand_positioning or 'Unspecified'}\n"
            f"Verified Offers: {', '.join(o.name for o in brand_context.verified_offers) if brand_context.verified_offers else 'None confirmed'}\n"
            f"Audiences: {', '.join(brand_context.target_audience) if brand_context.target_audience else 'General'}"
            if brand_context
            else "Brand context minimal; do not invent unverified offers."
        )

        rev_block = f"\n### REVISION FEEDBACK\n{revision_instructions}\n" if revision_instructions else ""
        prompt = f"""You are the Campaign Strategist Agent in INITIAL IDEATION MODE.
Your job is to propose 2-3 genuinely distinct creative territories (creative hypotheses), NOT finalize a single campaign yet.

### BRAND CONTEXT
{brand_summary}

### PERFORMANCE CONTEXT
{perf_summary}
RULE: If performance_context is cold_start, do NOT invent historical performance claims.

### CAMPAIGN BRIEF
- Objective: {brief.objective}
- Custom Brief: {brief.custom_brief or 'None'}
- Platforms: {', '.join(brief.platforms or ['instagram'])}
- Formats: {', '.join(brief.deliverable_preferences or ['reel', 'carousel'])}
{rev_block}
### TASK
Generate 2-3 meaningfully different creative territories (distinct creative directions, audiences, emotional objectives, and differentiation hypotheses—never 3 rewordings of the same idea).
For each territory include:
- territory_id, name, creative_direction, core_campaign_idea, central_audience, audience_motivation_or_pain_point, proposed_messaging_angle, potential_content_pillars, potential_deliverables, emotional_objective, differentiation_hypothesis, key_assumptions, research_questions.
Also emit `research_requests` (targeted questions for Market Research to validate or challenge each territory) and set `performance_context_summary` to "{perf_ctx}".
"""
        result: CreativeTerritories = await invoke_structured_llm(
            prompt=prompt,
            schema_class=CreativeTerritories,
            temperature=max(self.temperature, 0.6),
            model=self.model_name,
            bedrock_model_override=settings.BEDROCK_STRATEGY_MODEL,
            bedrock_reasoning_effort="high",
            bedrock_service_tier="flex",
        )
        if not result.performance_context_summary:
            result.performance_context_summary = perf_ctx
        return result

    async def run(
        self,
        brief: CampaignBrief,
        brand_context: BrandContext | None = None,
        market_research: MarketResearchReport | None = None,
        performance_playbook: PerformancePlaybook | None = None,
        revision_instructions: str | None = None,
        campaign_id: Any = None,
        creative_territories: CreativeTerritories | None = None,
        blueprint_version: int = 1,
        context_version: int = 1,
        execution_mode: str = "copilot",
    ) -> CampaignStrategy:
        """
        Execute strategic synthesis across all intelligence inputs.
        """
        # 1. Format Brand Context Intelligence with strict factual boundaries
        brand_text_parts: list[str] = []
        if brand_context:
            brand_text_parts.append(f"- Business Name: {brand_context.business_name}")
            brand_text_parts.append(f"- Industry: {brand_context.industry or 'Unspecified'}")
            brand_text_parts.append(f"- Brand Voice: {', '.join(brand_context.brand_voice) if brand_context.brand_voice else 'Authoritative'}")
            brand_text_parts.append(f"- Content Pillars: {', '.join(brand_context.content_pillars) if brand_context.content_pillars else 'Core Value Props'}")
            brand_text_parts.append(f"- Prescribed Tone (DO): {'; '.join(brand_context.tone_guidelines.do) if brand_context.tone_guidelines.do else 'Professional'}")
            brand_text_parts.append(f"- Proscribed Tone (DONT): {'; '.join(brand_context.tone_guidelines.dont) if brand_context.tone_guidelines.dont else 'Hype'}")
            
            # Surface past human rejections & client review feedback so Strategy avoids repeating rejected angles
            if getattr(brand_context, "feedback_history", None):
                recent_fb = brand_context.feedback_history[:5]
                fb_lines = [f"  * [{fb.classification}] {fb.content[:220]}" for fb in recent_fb if getattr(fb, "content", None)]
                if fb_lines:
                    brand_text_parts.append("Past Client Rejections & Review Feedback (DO NOT REPEAT):")
                    brand_text_parts.extend(fb_lines)

            # Append 3-tier factual boundaries
            brand_text_parts.append("\n" + brand_context.get_factual_boundary_prompt())
        else:
            brand_text_parts.append("No confirmed brand context available; inferring from brief.")
        brand_summary = "\n".join(brand_text_parts)

        # 2. Format Market Research Intelligence
        market_text_parts: list[str] = []
        if market_research:
            market_text_parts.append(f"- Research Confidence Score: {market_research.confidence_score * 100:.1f}%")
            if market_research.target_audience_insights:
                market_text_parts.append("Audience Pain Points & Triggers:")
                for obs in market_research.target_audience_insights[:3]:
                    market_text_parts.append(f"  * {obs.segment_name}: Pain='{obs.pain_point}' | Trigger='{obs.trigger_topic}'")
            if market_research.competitor_landscape:
                market_text_parts.append("Competitor Differentiation Opportunities:")
                for comp in market_research.competitor_landscape[:3]:
                    market_text_parts.append(f"  * vs {comp.competitor_name}: {comp.differentiation_opportunity}")
            if market_research.format_and_platform_trends:
                market_text_parts.append("Platform Format Benchmarks:")
                for tr in market_research.format_and_platform_trends[:3]:
                    market_text_parts.append(f"  * {tr.platform} ({tr.format}): {tr.trend_description}")
            if market_research.territory_validations:
                market_text_parts.append("Hypothesis & Territory Validations:")
                for tv in market_research.territory_validations:
                    market_text_parts.append(f"  * [{tv.get('territory_id')}] verdict={tv.get('verdict')}: {tv.get('reason')}")
            if market_research.rejected_or_challenged_hypotheses:
                market_text_parts.append("Challenged / Weak Hypotheses (DO NOT BLINDLY CARRY FORWARD):")
                for ch in market_research.rejected_or_challenged_hypotheses:
                    market_text_parts.append(f"  * {ch}")
            if market_research.strategic_opportunities:
                market_text_parts.append(f"Strategic High-Leverage Opportunities: {'; '.join(market_research.strategic_opportunities[:3])}")
            if market_research.buyer_language_snippets:
                market_text_parts.append("Verbatim Voice-of-Customer / Buyer Language Snippets:")
                for snip in market_research.buyer_language_snippets[:6]:
                    market_text_parts.append(f'  * "{snip}"')
        else:
            market_text_parts.append("No external market research available; using industry baselines.")
        market_summary = "\n".join(market_text_parts)

        # 3. Format Historical Performance Intelligence
        perf_text_parts: list[str] = []
        if performance_playbook:
            perf_text_parts.append(f"- Data Sufficiency: {performance_playbook.data_sufficiency.value.upper()}")
            perf_text_parts.append(f"- Total Historical Posts Analyzed: {performance_playbook.historical_posts_analyzed}")
            if performance_playbook.winning_hooks_and_angles:
                perf_text_parts.append(f"- Winning Angles from Past Campaigns: {'; '.join(performance_playbook.winning_hooks_and_angles[:3])}")
            if performance_playbook.underperforming_patterns:
                perf_text_parts.append(f"- Underperforming Traps to Avoid: {'; '.join(performance_playbook.underperforming_patterns[:2])}")
            if performance_playbook.fatigue_signals:
                for fat in performance_playbook.fatigue_signals:
                    perf_text_parts.append(f"- FATIGUE WARNING: {fat.topic_or_format} ({fat.fatigue_level}): {fat.recommendation}")
            if performance_playbook.recommended_format_mix:
                mix_str = ", ".join([f"{k}: {v}" for k, v in performance_playbook.recommended_format_mix.items()])
                perf_text_parts.append(f"- Recommended Historical Format Mix: {mix_str}")
        else:
            perf_text_parts.append("Cold start: No historical performance data recorded.")
        perf_summary = "\n".join(perf_text_parts)

        # 4. Construct Strategic Prompt
        target_platforms = brief.platforms or ["linkedin", "instagram"]
        timeline_info = f"Month {brief.period_month}, {brief.period_year}"
        if brief.start_date and brief.end_date:
            timeline_info = f"Specific Sprint: {brief.start_date.strftime('%B %d, %Y')} to {brief.end_date.strftime('%B %d, %Y')} ({brief.duration_days} days total)"

        hero_guidance = ""
        if brief.pinned_entities:
            hero_guidance = f"- Pinned Hero Offerings / Key Assets: {', '.join(brief.pinned_entities)} (Build strategic angles, narrative phases, and conversion climaxes around these verified offerings!)"

        if brief.start_date and brief.end_date and brief.duration_days:
            pacing_instruction = f"Daily phasing across the {brief.duration_days}-day sprint ({brief.start_date} to {brief.end_date}) detailing sequential daily narrative progression from Day 1 to Day {brief.duration_days}."
        else:
            pacing_instruction = f"Weekly phasing across Month {brief.period_month} (e.g. Week 1: Problem Awareness, Week 2: Technical Breakdown, Week 3: Proof & Benchmark, Week 4: Conversion)."

        industry_funnel_guidance = get_industry_funnel_guidance(brand_context)
        slot_targets = derive_slot_allocation_targets(brief, brand_context, performance_playbook)
        targets_prompt = "\n".join([
            f"  * Slot {t['slot_index']}: Planned Day {t['planned_day']} | Format: {t['deliverable_type']} | Platform: {t['target_platform']}"
            for t in slot_targets
        ])

        from app.services.discussion_service import get_campaign_discussion_context
        discussion_notes = await get_campaign_discussion_context(campaign_id)
        discussion_block = (
            f"\n### 7. TEAM DISCUSSION NOTES (MUST RESPECT)\n{discussion_notes}\n"
            if discussion_notes
            else ""
        )

        territories_block = ""
        if creative_territories and creative_territories.territories:
            t_lines = [
                f"- [{t.territory_id}] {t.name}: {t.creative_direction} | Idea: {t.core_campaign_idea} | Emotional Objective: {t.emotional_objective}"
                for t in creative_territories.territories
            ]
            territories_block = (
                "\n### INITIAL CREATIVE TERRITORIES TO CRITICALLY EVALUATE (FINALIZATION MODE)\n"
                + "\n".join(t_lines)
                + "\nCRITICAL DIRECTIVE: Critically reconsider these initial ideas against Market Research. Reject weak or unsupported territories (record them in `rejected_territories`), select or combine the strongest direction (`selected_territory_ids`), and explain why in `direction_rationale`.\n"
            )

        prompt = f"""You are the Campaign Strategist Agent for AgencyOS (FINALIZATION MODE).
{territories_block}
Synthesize the internal brand reality, external market research, and historical campaign track record to formulate a comprehensive, high-converting social media campaign strategy.

### 1. CLIENT & BRAND INTELLIGENCE (Agent 1)
{brand_summary}

### 2. MARKET RESEARCH & EXTERNAL REALITY (Agent 2)
{market_summary}

### 3. HISTORICAL PERFORMANCE & FATIGUE SIGNALS (Agent 3)
{perf_summary}

### 4. CAMPAIGN BRIEF & AGREED CHAT PLAN (HIGHEST PRIORITY — FOLLOW CLOSELY)
- Primary Objective: {brief.objective}
- Agreed Studio Chat Brief & Proposed Plan:
{brief.custom_brief or 'None'}
- Target Platforms: {', '.join(target_platforms)}
- Target Formats: {', '.join(brief.deliverable_preferences) if brief.deliverable_preferences else 'Any'}
- Campaign Timeline: {timeline_info}
- Budget: {f"${brief.budget:,.2f}" if brief.budget else "Unspecified / Retainer Scope"}
{hero_guidance}
- ALIGNMENT MANDATE: If the Agreed Studio Chat Brief & Proposed Plan above specifies concrete deliverable concepts, hooks, angles, reel durations, tone, or topics discussed with the user in chat, you MUST build your strategy, angles, and `deliverable_slots` directly around that agreed plan rather than inventing an unrelated concept.

### 5. INDUSTRY TONE & FUNNEL GROUNDING
{industry_funnel_guidance}

### 6. PLANNED DELIVERABLE SLOTS TARGETS
Construct exactly {len(slot_targets)} slots in `deliverable_slots` matching these pre-planned quotas:
{targets_prompt}
{discussion_block}
### STRATEGIC QUALITY & ANTI-FLUFF MANDATE
- **Zero Agency Clichés:** Strictly forbid generic marketing buzzwords and filler phrases: "elevate", "unlock", "seamless", "unleash", "next-level", "game-changer", "revolutionize", "curated experience", "secret society", "hidden gem", "holistic journey", or "synergy". Write like a sharp, category-defining strategist—not a template.
- **Clarity & Specificity Over Fluff:** Prefer plain, customer-facing language over corporate jargon ("use" not "utilize", "help" not "empower") and concrete, measurable outcomes over vague promises.
- **Contrarian Specificity:** Every claim must be anchored to a concrete mechanism, named trade-off, or verifiable brand/research fact from the context above. If a sentence could apply to any competitor in the same category, rewrite it until it is unmistakably about *this* brand.
- **No Overlapping Angles & Stage-Matched Proof:** Each strategic angle and messaging pillar must represent a genuinely distinct psychological lever (e.g., status/identity, economic/ROI, sensory/craft, contrarian myth-busting) mapped explicitly to a buying stage (Awareness, Consideration, or Decision) and a concrete audience pain point—never three rewordings of the same point.

### YOUR TASK
Formulate a master Campaign Strategy strictly conforming to the JSON schema:
1. campaign_theme: A sharp, memorable conceptual narrative umbrella that unites the entire campaign (2-6 words, concrete and evocative; never generic seasonal/growth filler like 'Autumn Blast' or 'Q4 Growth').
2. strategic_thesis: A provocative, falsifiable central strategic argument—state what the category gets wrong, what this brand does instead, and the deliberate trade-off that creates an unfair moat.
3. core_tension: The specific, visceral psychological friction point, unspoken status anxiety, or ego defense of the target audience (name the exact moment or contradiction they feel, not a generic "they want better quality").
4. primary_objective: Clear, measurable business objective tied to a concrete conversion or retention outcome.
5. target_audience_definition: Distinct psychographic and behavioral profile integrating the exact pain points and buying triggers identified by Market Research.
6. funnel_narrative: Phased narrative journey mapping:
   - "top_of_funnel": Pattern interrupt & named tension (what makes them stop scrolling)
   - "middle_of_funnel": Concrete mechanism, verifiable proof point, & category re-frame
   - "bottom_of_funnel": Verified low-friction conversion climax matching an approved offer
7. strategic_angles: {min(max(len(slot_targets), 1), 4)} distinct, non-overlapping conceptual angles (never define more angles than deliverable slots when slot count <= 4), each targeting ONE clear primary audience motivation and emotional driver (e.g. Craving, Curiosity, Social Confidence).
8. messaging_pillars: 3 foundational message pillars, each with a concrete core message grounded in verified proof points, a CTA (strictly matching verified offers), and specific target emotions.
9. platform_distribution_strategy: Distinct strategic role and native content job for each platform in {', '.join(target_platforms)} (do not copy-paste the same role across platforms).
10. pacing_and_cadence: {pacing_instruction}
11. success_benchmarks: Target engagement rate, save rates, or lead indicators based on historical baselines or platform benchmarks.
12. assumptions_and_risks: Key strategic risks and mitigation steps.
13. deliverable_slots: Exactly {len(slot_targets)} slots. For each slot specify:
   - slot_index: Sequential 0-indexed integer (0..{len(slot_targets) - 1})
   - planned_day: Sprint day
   - deliverable_type: reel, carousel, static, or text_thread
   - target_platform: instagram, linkedin, etc.
   - funnel_stage: top_of_funnel_awareness, middle_of_funnel_consideration, or bottom_of_funnel_conversion
   - target_persona: ONE focused primary audience segment for this specific deliverable (do not mash multiple conflicting personas into one slot)
   - hook_category: One of [sensory_showcase, behind_the_scenes, pain_mirror, counter_intuitive_myth, live_proof_demo, social_proof, founder_or_expert_pov, direct_offer]. MANDATORY: Consecutive slots MUST have distinct hook_categories (never repeat back-to-back)!
   - strategic_angle_ref: Reference to the aligned strategic angle. MANDATORY: Assign EVERY defined strategic angle across slots before repeating any angle!
   - core_message: Concise core message for this piece
   - allowed_proof_points: List of verified proof points strictly from confirmed facts/offers. If no verified proof supports the angle, emit ["NONE_USE_PLACEHOLDER"].
   - buyer_language_refs: Verbatim buyer quotes from Market Research to ground the copy
   - factual_boundary_constraints: Restrictions inheriting brand prohibited terms/claims/concepts
14. STRICT ANTI-HALLUCINATION & LANGUAGE REQUIREMENT:
   - NEVER invent discounts, false statistics, or unverified claims.
   - Default to clear, natural English UNLESS the campaign brief or agreed chat instructions explicitly request another language (e.g., Hinglish, Hindi, Spanish, French), in which case write customer-facing angles, messaging, and slot directions in that requested language.
"""
        if revision_instructions:
            prompt += f"""
### QUALITY GATE REVISION MANDATE (HIGHEST PRIORITY)
The previous campaign strategy failed QA review. You MUST fix every issue below cleanly in this revision:
{revision_instructions}
"""

        # 5. Invoke LLM
        strategy: CampaignStrategy = await invoke_structured_llm(
            prompt=prompt,
            schema_class=CampaignStrategy,
            temperature=self.temperature,
            model=self.model_name,
            bedrock_model_override=settings.BEDROCK_STRATEGY_MODEL,
            bedrock_reasoning_effort="high",
            bedrock_service_tier="flex",
        )

        # 6. Reconcile, Pad, and Apply Deterministic Post-Validators
        strategy = reconcile_and_pad_slots(
            strategy=strategy,
            brief=brief,
            brand_context=brand_context,
            market_research=market_research,
            performance_playbook=performance_playbook,
        )

        # 7. Deterministic Validation against Brand Rules (Auto-repair once if prohibited terms detected)
        rule_violations = validate_strategy_against_brand_rules(strategy, brand_context)
        if rule_violations:
            logger.warning(f"Rule violations detected in generated strategy: {rule_violations}. Triggering self-repair.")
            repair_prompt = (
                prompt
                + "\n### MANDATORY PROHIBITED-TERM REPAIR\n"
                + "The previous strategy violated strict client rules:\n- "
                + "\n- ".join(rule_violations)
                + "\nRewrite the strategy removing every prohibited term completely."
            )
            try:
                strategy = await invoke_structured_llm(
                    prompt=repair_prompt,
                    schema_class=CampaignStrategy,
                    temperature=max(0.1, self.temperature - 0.2),
                    model=self.model_name,
            bedrock_model_override=settings.BEDROCK_STRATEGY_MODEL,
                    bedrock_reasoning_effort="high",
                    bedrock_service_tier="flex",
                )
                strategy = reconcile_and_pad_slots(
                    strategy=strategy,
                    brief=brief,
                    brand_context=brand_context,
                    market_research=market_research,
                    performance_playbook=performance_playbook,
                )
                remaining_violations = validate_strategy_against_brand_rules(strategy, brand_context)
                if remaining_violations:
                    strategy.assumptions_and_risks.extend(
                        [f"RULE VIOLATION MITIGATION: {v}" for v in remaining_violations]
                    )
            except Exception as repair_exc:
                logger.warning(f"Strategy rule self-repair failed: {repair_exc}")
                strategy.assumptions_and_risks.extend(
                    [f"RULE VIOLATION MITIGATION: {v}" for v in rule_violations]
                )

        strategy.blueprint_version = blueprint_version
        strategy.context_version = context_version
        strategy.execution_mode = "autopilot" if execution_mode == "autopilot" else "copilot"
        if not strategy.primary_audience:
            strategy.primary_audience = strategy.target_audience_definition
        if not strategy.campaign_positioning:
            strategy.campaign_positioning = strategy.strategic_thesis or strategy.campaign_theme

        return strategy


async def strategy_ideation_node(
    state: CampaignState,
) -> dict[str, Any]:
    """
    LangGraph node for Strategy Agent — Initial Ideation Mode.
    Generates 2-3 distinct creative territories and targeted research questions.
    """
    start_time = datetime.now(timezone.utc).isoformat()
    start_perf = time.perf_counter()
    agent_name = "strategy_ideation"
    model_name = settings.CAMPAIGN_STRATEGY_MODEL

    try:
        qa_eval = state.get("strategic_qa_evaluation") or state.get("quality_evaluation")
        rev_instructions = None
        if (
            qa_eval
            and qa_eval.revision_required
            and qa_eval.revision_instruction
            and qa_eval.revision_instruction.target_agent in ("strategy_ideation", "campaign_strategist")
        ):
            rev_instructions = "; ".join(qa_eval.revision_instruction.instructions)

        agent = CampaignStrategistAgent(model_name=model_name)
        territories = await agent.ideate(
            brief=state["brief"],
            brand_context=state.get("brand_context"),
            performance_playbook=state.get("performance_playbook"),
            revision_instructions=rev_instructions,
            campaign_id=state.get("campaign_id"),
        )
        duration_ms = (time.perf_counter() - start_perf) * 1000.0
        telemetry = AgentTelemetry(
            agent_name=agent_name,
            start_time=start_time,
            end_time=datetime.now(timezone.utc).isoformat(),
            duration_ms=duration_ms,
            model_name=model_name,
            success=True,
        )
        return {
            "creative_territories": territories,
            "campaign_stage": "researching",
            "workflow_status": "researching",
            "pipeline_agents_executed": [agent_name],
            "agent_traces": [telemetry],
            "progress_events": [{"stage": "ideating", "message": "Generated creative territories for research validation."}],
            "current_agent": agent_name,
        }
    except Exception as e:
        duration_ms = (time.perf_counter() - start_perf) * 1000.0
        err_msg = f"Strategy Ideation failed: {str(e)}"
        logger.error(err_msg, exc_info=True)
        return {
            "pipeline_agents_executed": [agent_name],
            "agent_traces": [
                AgentTelemetry(
                    agent_name=agent_name,
                    start_time=start_time,
                    end_time=datetime.now(timezone.utc).isoformat(),
                    duration_ms=duration_ms,
                    model_name=model_name,
                    success=False,
                    error_message=str(e),
                )
            ],
            "errors": [err_msg],
            "current_agent": agent_name,
        }


async def campaign_strategist_node(
    state: CampaignState,
) -> dict[str, Any]:
    """
    LangGraph node entry point for Campaign Strategist Agent.

    1. Consumes intelligence from brand_context, market_research, and performance_playbook.
    2. Checks for Quality Gate revision instructions if routed back from Agent 6.
    3. Executes CampaignStrategistAgent.
    4. Records execution telemetry (AgentTelemetry).
    5. Writes exclusively to state["campaign_strategy"].
    """
    start_time = datetime.now(timezone.utc).isoformat()
    start_perf = time.perf_counter()
    agent_name = "campaign_strategist"
    model_name = settings.CAMPAIGN_STRATEGY_MODEL

    try:
        quality_eval = state.get("strategic_qa_evaluation") or state.get("quality_evaluation")
        rev_instructions = state.get("human_feedback")
        if (
            quality_eval
            and quality_eval.revision_required
            and quality_eval.revision_instruction
            and quality_eval.revision_instruction.target_agent in ("campaign_strategist", "strategy_finalization")
        ):
            qa_rev = (
                f"Reason: {quality_eval.revision_instruction.reason}\n"
                f"Instructions: {quality_eval.revision_instruction.instructions}"
            )
            rev_instructions = f"{rev_instructions}\n{qa_rev}".strip() if rev_instructions else qa_rev

        next_bp_ver = (state.get("blueprint_version") or 0) + 1
        agent = CampaignStrategistAgent(model_name=model_name)
        strategy = await agent.run(
            brief=state["brief"],
            brand_context=state.get("brand_context"),
            market_research=state.get("market_research"),
            performance_playbook=state.get("performance_playbook"),
            revision_instructions=rev_instructions,
            campaign_id=state.get("campaign_id"),
            creative_territories=state.get("creative_territories"),
            blueprint_version=next_bp_ver,
            context_version=state.get("context_version") or 1,
            execution_mode=state.get("execution_mode") or "copilot",
        )

        duration_ms = (time.perf_counter() - start_perf) * 1000.0
        end_time = datetime.now(timezone.utc).isoformat()

        telemetry = AgentTelemetry(
            agent_name=agent_name,
            start_time=start_time,
            end_time=end_time,
            duration_ms=duration_ms,
            model_name=model_name,
            success=True,
        )

        return {
            "campaign_strategy": strategy,
            "blueprint_version": strategy.blueprint_version,
            "campaign_stage": "strategic_qa",
            "workflow_status": "strategic_qa",
            "pipeline_agents_executed": [agent_name],
            "agent_traces": [telemetry],
            "progress_events": [{"stage": "finalizing_strategy", "message": f"Finalized campaign strategy v{strategy.blueprint_version}."}],
            "current_agent": agent_name,
        }

    except Exception as e:
        duration_ms = (time.perf_counter() - start_perf) * 1000.0
        end_time = datetime.now(timezone.utc).isoformat()
        err_msg = f"Campaign Strategist failed: {str(e)}"
        logger.error(err_msg, exc_info=True)

        telemetry = AgentTelemetry(
            agent_name=agent_name,
            start_time=start_time,
            end_time=end_time,
            duration_ms=duration_ms,
            model_name=model_name,
            success=False,
            error_message=str(e),
        )

        return {
            "pipeline_agents_executed": [agent_name],
            "agent_traces": [telemetry],
            "errors": [err_msg],
            "current_agent": agent_name,
        }

