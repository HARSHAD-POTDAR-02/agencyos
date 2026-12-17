"""
Google Drive public/shared link importer.
Downloads shared files from Google Drive (including large-file virus-scan confirmation bypass)
and streams them directly into Backblaze B2 / local storage via save_async_stream.
"""
from __future__ import annotations

import logging
import mimetypes
import re
import uuid
from dataclasses import dataclass
from urllib.parse import parse_qs, unquote, urlparse

import httpx

from app.services.storage_service import save_async_stream

logger = logging.getLogger(__name__)

_DRIVE_ID_PATTERNS = [
    re.compile(r"/file/d/([a-zA-Z0-9_-]{10,})"),
    re.compile(r"/d/([a-zA-Z0-9_-]{10,})"),
    re.compile(r"[?&]id=([a-zA-Z0-9_-]{10,})"),
]


class GoogleDriveImportError(ValueError):
    """Raised when a Google Drive URL is invalid, private, or cannot be downloaded."""


@dataclass
class ImportedDriveAsset:
    storage_key: str
    checksum_sha256: str
    file_size_bytes: int
    file_name: str
    content_type: str


def extract_google_drive_file_id(url: str) -> str | None:
    """Extract the Google Drive file ID from common share/view/uc URLs."""
    raw = (url or "").strip()
    if not raw:
        return None
    parsed = urlparse(raw)
    host = (parsed.netloc or "").lower()
    if "drive.google.com" not in host and "drive.usercontent.google.com" not in host:
        return None
    for pat in _DRIVE_ID_PATTERNS:
        m = pat.search(raw)
        if m:
            return m.group(1)
    qs = parse_qs(parsed.query)
    if "id" in qs and qs["id"]:
        return qs["id"][0]
    return None


def _parse_filename_from_cd(cd_header: str | None, fallback_id: str, content_type: str) -> str:
    if cd_header:
        m_utf8 = re.search(r"filename\*\s*=\s*UTF-8''([^;\r\n]+)", cd_header, flags=re.IGNORECASE)
        if m_utf8:
            return unquote(m_utf8.group(1).strip().strip('"'))
        m_plain = re.search(r'filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\r\n]+)', cd_header, flags=re.IGNORECASE)
        if m_plain:
            name = (m_plain.group(1) or m_plain.group(2) or "").strip().strip('"')
            if name:
                return name
    ext = mimetypes.guess_extension((content_type or "").split(";")[0].strip()) or ""
    if ext == ".jpe":
        ext = ".jpg"
    return f"drive_{fallback_id[:12]}{ext}"


def _extract_confirm_params(html_text: str, file_id: str) -> dict[str, str] | None:
    """Parse Google Drive's large-file virus-scan HTML form for confirm/uuid tokens."""
    if "download-form" not in html_text and "confirm=" not in html_text:
        return None
    params: dict[str, str] = {"id": file_id, "export": "download"}
    for name in ("confirm", "uuid", "at"):
        m = re.search(rf'name="{name}"\s+value="([^"]+)"', html_text)
        if m:
            params[name] = m.group(1)
    if "confirm" not in params:
        m_qs = re.search(r"confirm=([0-9A-Za-z_-]+)", html_text)
        if m_qs:
            params["confirm"] = m_qs.group(1)
    return params if ("confirm" in params or "uuid" in params) else None


async def _stream_response_to_storage(
    resp: httpx.Response,
    file_id: str,
    deliverable_id: uuid.UUID,
    allowed_image_only: bool,
) -> ImportedDriveAsset:
    ctype = (resp.headers.get("content-type") or "application/octet-stream").split(";")[0].strip().lower()
    if ctype.startswith("text/html"):
        raise GoogleDriveImportError(
            "Could not download Google Drive file (link may be private or a folder). Share a single file as 'Anyone with the link'."
        )
    fname = _parse_filename_from_cd(resp.headers.get("content-disposition"), file_id, ctype)
    if allowed_image_only and not (
        ctype.startswith("image/") or fname.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))
    ):
        raise GoogleDriveImportError("Reel cover must be an image file (JPG, PNG, or WEBP).")
    storage_key, checksum, size = await save_async_stream(
        resp.aiter_bytes(chunk_size=1024 * 1024),
        filename=fname,
        content_type=ctype,
        deliverable_id=deliverable_id,
    )
    return ImportedDriveAsset(
        storage_key=storage_key,
        checksum_sha256=checksum,
        file_size_bytes=size,
        file_name=fname,
        content_type=ctype,
    )


async def import_google_drive_file(
    drive_url: str,
    deliverable_id: uuid.UUID,
    allowed_image_only: bool = False,
) -> ImportedDriveAsset:
    """
    Download a shared Google Drive file and stream it into Backblaze B2 / local storage.
    """
    file_id = extract_google_drive_file_id(drive_url)
    if not file_id:
        raise GoogleDriveImportError(
            "Invalid Google Drive link. Paste a link like https://drive.google.com/file/d/<ID>/view."
        )

    download_url = f"https://drive.google.com/uc?export=download&id={file_id}"

    async with httpx.AsyncClient(follow_redirects=True, timeout=httpx.Timeout(120.0, connect=20.0)) as client:
        async with client.stream("GET", download_url) as resp:
            if resp.status_code >= 400:
                raise GoogleDriveImportError(
                    f"Google Drive returned HTTP {resp.status_code}. Make sure the file is shared as 'Anyone with the link'."
                )
            ctype = (resp.headers.get("content-type") or "application/octet-stream").split(";")[0].strip().lower()

            if not ctype.startswith("text/html"):
                return await _stream_response_to_storage(resp, file_id, deliverable_id, allowed_image_only)

            body = (await resp.aread()).decode("utf-8", errors="ignore")
            confirm_params = _extract_confirm_params(body, file_id)
            if not confirm_params:
                raise GoogleDriveImportError(
                    "This Google Drive file is private or requires sign-in. Set sharing to 'Anyone with the link can view' and try again."
                )

        confirm_url = "https://drive.usercontent.google.com/download"
        async with client.stream("GET", confirm_url, params=confirm_params) as resp2:
            if resp2.status_code >= 400:
                raise GoogleDriveImportError(f"Google Drive download failed (HTTP {resp2.status_code}).")
            return await _stream_response_to_storage(resp2, file_id, deliverable_id, allowed_image_only)
