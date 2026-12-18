"""
Maps approved Campaign Plan deliverables (reel_scenes, carousel_slides, hooks, captions, CTAs)
1-to-1 into Task Teleprompter script_blocks and storyboard summaries.
"""
from __future__ import annotations

import re
from typing import Any


def _parse_timestamp_duration(ts_range: str | None, default: int = 5) -> int:
    """Parse '0:03 - 0:11' or '00:10-00:22' into integer seconds."""
    if not ts_range:
        return default
    matches = re.findall(r"(?:(\d+):)?(\d+)", str(ts_range))
    if len(matches) < 2:
        return default
    try:
        m1, s1 = int(matches[0][0] or 0), int(matches[0][1])
        m2, s2 = int(matches[1][0] or 0), int(matches[1][1])
        dur = (m2 * 60 + s2) - (m1 * 60 + s1)
        return dur if 1 <= dur <= 180 else default
    except Exception:
        return default


def find_matching_plan_deliverable(
    deliverable: Any,
    campaign: Any,
) -> dict[str, Any] | None:
    """
    Robustly find the matching deliverable dict inside campaign.ai_plan_draft['deliverables'],
    handling both explicit deliverable_id links and hero_entity-prefixed titles ('Hero: Title').
    """
    draft = getattr(campaign, "ai_plan_draft", None)
    if not isinstance(draft, dict):
        return None
    plan_delivs = draft.get("deliverables") or []
    if not isinstance(plan_delivs, list):
        return None

    deliv_id_str = str(getattr(deliverable, "id", "") or "").strip()
    deliv_title = str(getattr(deliverable, "title", "") or "").strip().lower()
    deliv_type = str(getattr(deliverable, "deliverable_type", "") or "").strip().lower()

    # 1. Exact ID match
    if deliv_id_str:
        for d in plan_delivs:
            if isinstance(d, dict) and str(d.get("deliverable_id") or "") == deliv_id_str:
                return d

    # 2. Exact title match or hero-prefixed title match ('Hero: Raw Title')
    for d in plan_delivs:
        if not isinstance(d, dict):
            continue
        raw_t = str(d.get("title") or "").strip().lower()
        if not raw_t:
            continue
        if raw_t == deliv_title or deliv_title.endswith(f": {raw_t}"):
            return d

    # 3. Substring / prefix match when titles were truncated cleanly
    for d in plan_delivs:
        if not isinstance(d, dict):
            continue
        raw_t = str(d.get("title") or "").strip().lower()
        if raw_t and len(raw_t) >= 8 and (raw_t in deliv_title or deliv_title in raw_t):
            return d

    # 4. Fallback: unique type match
    if deliv_type:
        type_matches = [
            d for d in plan_delivs
            if isinstance(d, dict) and str(d.get("deliverable_type") or "").strip().lower() == deliv_type
        ]
        if len(type_matches) == 1:
            return type_matches[0]

    return None


def build_script_blocks_from_plan_item(item: dict[str, Any] | None) -> list[dict[str, Any]]:
    """
    Convert an approved campaign deliverable dict (reel_scenes / carousel_slides / copy)
    into structured Task script_blocks matching the approved Campaign Plan 1-to-1.
    """
    if not isinstance(item, dict):
        return []

    reel_scenes = item.get("reel_scenes") or []
    if isinstance(reel_scenes, list) and len(reel_scenes) > 0:
        blocks: list[dict[str, Any]] = []
        for idx, sc in enumerate(reel_scenes, start=1):
            if not isinstance(sc, dict):
                continue
            snum = sc.get("scene_number") or idx
            ts = str(sc.get("timestamp_range") or "").strip()
            vo = str(
                sc.get("spoken_audio_or_voiceover")
                or sc.get("voiceover_dialogue")
                or sc.get("voiceover")
                or sc.get("audio")
                or ""
            ).strip()
            overlay = str(sc.get("on_screen_text") or "").strip()
            visual = str(sc.get("visual_action") or "").strip()
            title = f"Scene {snum} ({ts})" if ts else f"Scene {snum}"
            audio_parts = []
            if overlay:
                audio_parts.append(f"Text Overlay: {overlay}")
            if idx == 1 and item.get("audio_vibe"):
                audio_parts.append(f"Audio: {item['audio_vibe']}")
            blocks.append({
                "id": f"scene-{snum}",
                "scene_number": int(snum) if str(snum).isdigit() else idx,
                "title": title,
                "spoken_words": vo or overlay,
                "visual_cue": visual or str(item.get("visual_concept") or ""),
                "audio_notes": " • ".join(audio_parts),
                "duration_seconds": _parse_timestamp_duration(ts, default=5),
            })
        if blocks:
            return blocks

    carousel_slides = item.get("carousel_slides") or []
    if isinstance(carousel_slides, list) and len(carousel_slides) > 0:
        blocks = []
        for idx, sl in enumerate(carousel_slides, start=1):
            if not isinstance(sl, dict):
                continue
            snum = sl.get("slide_number") or idx
            role = str(sl.get("role") or "content").strip()
            headline = str(sl.get("headline") or "").strip()
            body = str(sl.get("body_copy") or "").strip()
            layout = str(sl.get("visual_layout") or "").strip()
            title = f"Slide {snum} ({role})" + (f": {headline}" if headline else "")
            blocks.append({
                "id": f"slide-{snum}",
                "scene_number": int(snum) if str(snum).isdigit() else idx,
                "title": title,
                "spoken_words": body or headline,
                "visual_cue": layout,
                "audio_notes": f"Headline: {headline}" if headline else "",
                "duration_seconds": 5,
            })
        if blocks:
            return blocks

    # Fallback: build from the deliverable's actual hook, visual concept, caption & CTA
    hook_text = str(item.get("hook") or "").strip()
    concept_text = str(item.get("visual_concept") or "").strip()
    caption_text = str(item.get("caption") or "").strip()
    cta_text = str(item.get("cta") or "").strip()
    audio_text = str(item.get("audio_vibe") or "").strip()

    fallback_blocks: list[dict[str, Any]] = []
    if hook_text:
        fallback_blocks.append({
            "id": "scene-1",
            "scene_number": 1,
            "title": "Scene 1: Hook & Opening Angle",
            "spoken_words": hook_text,
            "visual_cue": concept_text or "Opening visual hook",
            "audio_notes": audio_text,
            "duration_seconds": 5,
        })
    if caption_text or concept_text:
        fallback_blocks.append({
            "id": "scene-2",
            "scene_number": len(fallback_blocks) + 1,
            "title": f"Scene {len(fallback_blocks) + 1}: Core Narrative",
            "spoken_words": caption_text or concept_text,
            "visual_cue": concept_text,
            "audio_notes": "",
            "duration_seconds": 15,
        })
    if cta_text:
        fallback_blocks.append({
            "id": "scene-3",
            "scene_number": len(fallback_blocks) + 1,
            "title": f"Scene {len(fallback_blocks) + 1}: Call to Action",
            "spoken_words": cta_text,
            "visual_cue": "Clean CTA end frame",
            "audio_notes": "",
            "duration_seconds": 5,
        })
    return fallback_blocks


def build_storyboard_summary_from_plan_item(item: dict[str, Any] | None) -> str:
    """Build a concise, production-ready storyboard & copy brief from the approved campaign deliverable."""
    if not isinstance(item, dict):
        return ""
    lines: list[str] = []
    if item.get("hook"):
        lines.append(f"HOOK: {item['hook']}")
    if item.get("visual_concept"):
        lines.append(f"VISUAL CONCEPT: {item['visual_concept']}")
    if item.get("caption"):
        lines.append(f"CAPTION: {item['caption']}")
    if item.get("cta"):
        lines.append(f"CTA: {item['cta']}")
    hashtags = item.get("hashtags") or []
    if isinstance(hashtags, list) and hashtags:
        lines.append(f"HASHTAGS: {' '.join(str(h) for h in hashtags)}")
    return "\n\n".join(lines)
