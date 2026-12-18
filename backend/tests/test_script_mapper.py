from types import SimpleNamespace

from app.services.script_mapper import (
    build_script_blocks_from_plan_item,
    build_storyboard_summary_from_plan_item,
    find_matching_plan_deliverable,
)


def test_find_matching_plan_deliverable_handles_hero_prefix():
    deliv = SimpleNamespace(
        id="deliv-uuid-1",
        title="Quinoa Salad: Served in Your Hands",
        deliverable_type="reel",
    )
    camp = SimpleNamespace(
        ai_plan_draft={
            "deliverables": [
                {
                    "title": "Served in Your Hands",
                    "deliverable_type": "reel",
                    "hook": "Hear the crack. See the colour.",
                }
            ]
        }
    )
    matched = find_matching_plan_deliverable(deliv, camp)
    assert matched is not None
    assert matched["hook"] == "Hear the crack. See the colour."


def test_build_script_blocks_maps_reel_scenes_verbatim():
    item = {
        "hook": "Hear the crack.",
        "audio_vibe": "Crisp ambient kitchen acoustics",
        "reel_scenes": [
            {
                "scene_number": 1,
                "timestamp_range": "0:00 - 0:03",
                "visual_action": "Cocktail pour close-up",
                "on_screen_text": "Hear the crack.",
                "spoken_audio_or_voiceover": "Hear the crack. See the colour.",
            },
            {
                "scene_number": 2,
                "timestamp_range": "0:03 - 0:11",
                "visual_action": "Quinoa salad side light",
                "on_screen_text": "Fresh details",
                "spoken_audio_or_voiceover": "Your table starts here.",
            },
        ],
    }
    blocks = build_script_blocks_from_plan_item(item)
    assert len(blocks) == 2
    assert blocks[0]["title"] == "Scene 1 (0:00 - 0:03)"
    assert blocks[0]["spoken_words"] == "Hear the crack. See the colour."
    assert blocks[0]["visual_cue"] == "Cocktail pour close-up"
    assert blocks[0]["duration_seconds"] == 3
    assert blocks[1]["duration_seconds"] == 8


def test_build_script_blocks_maps_carousel_slides_and_summary():
    item = {
        "hook": "Adjectives don't feed you.",
        "visual_concept": "Countertop plating sequence",
        "caption": "Fresh ingredients on camera.",
        "cta": "Reserve your table.",
        "hashtags": ["#One8Commune", "#FreshDining"],
        "carousel_slides": [
            {
                "slide_number": 1,
                "role": "cover",
                "headline": "Made where you can see it",
                "body_copy": "Quinoa salad prepared in front of you.",
                "visual_layout": "Full-bleed overhead frame",
            }
        ],
    }
    blocks = build_script_blocks_from_plan_item(item)
    assert len(blocks) == 1
    assert "Slide 1 (cover): Made where you can see it" == blocks[0]["title"]
    assert blocks[0]["spoken_words"] == "Quinoa salad prepared in front of you."

    summary = build_storyboard_summary_from_plan_item(item)
    assert "HOOK: Adjectives don't feed you." in summary
    assert "#One8Commune" in summary
