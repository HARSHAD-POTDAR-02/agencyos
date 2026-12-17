import json
from types import SimpleNamespace
from unittest.mock import patch

from app.routers.publishing import _resolve_reel_cover_url, build_media_url_snapshot
from app.schemas.publishing import PublishDeliverableRequest, ScheduleDeliverableRequest


def test_publish_and_schedule_schemas_accept_cover_fields():
    pub = PublishDeliverableRequest(
        mode="automated",
        platform="instagram",
        cover_url="https://example.com/cover.jpg",
        cover_storage_key="deliverables/123/cover.jpg",
    )
    assert pub.cover_url == "https://example.com/cover.jpg"
    assert pub.cover_storage_key == "deliverables/123/cover.jpg"

    sched = ScheduleDeliverableRequest(
        scheduled_at="2026-12-20T10:00:00Z",
        platform="instagram",
        cover_url="https://example.com/cover2.jpg",
    )
    assert sched.cover_url == "https://example.com/cover2.jpg"
    assert sched.cover_storage_key is None


def test_resolve_reel_cover_url_prefers_storage_key():
    with patch(
        "app.routers.publishing.get_effective_media_url",
        side_effect=lambda k: f"https://b2.example/{k}",
    ):
        payload = PublishDeliverableRequest(
            cover_storage_key="covers/abc.jpg",
            cover_url="https://fallback.example/x.jpg",
        )
        assert _resolve_reel_cover_url(payload) == "https://b2.example/covers/abc.jpg"

        payload_url_only = PublishDeliverableRequest(cover_url="  https://cdn.example/cover.png  ")
        assert _resolve_reel_cover_url(payload_url_only) == "https://cdn.example/cover.png"

        assert _resolve_reel_cover_url(PublishDeliverableRequest()) is None


def test_build_media_url_snapshot_encodes_reel_cover_when_present():
    deliverable = SimpleNamespace(id="d1")
    version = SimpleNamespace(storage_key="videos/reel.mp4", carousel_items=None)

    with patch(
        "app.routers.publishing.get_effective_media_url",
        side_effect=lambda k: f"https://b2.example/{k}",
    ):
        plain = build_media_url_snapshot(deliverable, version, payload=PublishDeliverableRequest())
        assert plain == "https://b2.example/videos/reel.mp4"

        with_cover = build_media_url_snapshot(
            deliverable,
            version,
            payload=PublishDeliverableRequest(cover_storage_key="covers/c1.jpg"),
        )
        parsed = json.loads(with_cover)
        assert parsed == {
            "video_url": "https://b2.example/videos/reel.mp4",
            "cover_storage_key": "covers/c1.jpg",
        }
