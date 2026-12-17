import uuid
from unittest.mock import patch

from app.services.google_drive_importer import (
    _extract_confirm_params,
    _parse_filename_from_cd,
    extract_google_drive_file_id,
)
from app.services.google_drive_service import build_google_oauth_url


def test_extract_google_drive_file_id_variants():
    assert extract_google_drive_file_id("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing") == "1AbCdEfGhIjKlMnOpQrStUvWxYz"
    assert extract_google_drive_file_id("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz") == "1AbCdEfGhIjKlMnOpQrStUvWxYz"
    assert extract_google_drive_file_id("https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOpQrStUvWxYz") == "1AbCdEfGhIjKlMnOpQrStUvWxYz"
    assert extract_google_drive_file_id("https://example.com/file.mp4") is None


def test_parse_filename_from_content_disposition():
    assert _parse_filename_from_cd('attachment; filename="reel_cut_v2.mp4"', "abc123", "video/mp4") == "reel_cut_v2.mp4"
    assert _parse_filename_from_cd("attachment; filename*=UTF-8''my%20cover.png", "abc123", "image/png") == "my cover.png"
    assert _parse_filename_from_cd(None, "1234567890abcdef", "image/jpeg") == "drive_1234567890ab.jpg"


def test_extract_confirm_params_from_virus_scan_html():
    html = '<form id="download-form" action="https://drive.usercontent.google.com/download"><input type="hidden" name="confirm" value="t"><input type="hidden" name="uuid" value="u-123"></form>'
    params = _extract_confirm_params(html, "file123")
    assert params == {"id": "file123", "export": "download", "confirm": "t", "uuid": "u-123"}
    assert _extract_confirm_params("<html>Sign in</html>", "file123") is None


def test_build_google_oauth_url_includes_agency_state_and_offline_access():
    aid = uuid.uuid4()
    with patch("app.services.google_drive_service.settings.GOOGLE_CLIENT_ID", "test-client-id"), patch(
        "app.services.google_drive_service.settings.GOOGLE_CLIENT_SECRET", "test-secret"
    ):
        url = build_google_oauth_url(aid, "https://app.breiva.in/settings")
    assert "client_id=test-client-id" in url
    assert "access_type=offline" in url
    assert f"state=gdrive%3A{aid}" in url
    assert "drive.readonly" in url
