"""
Google Drive OAuth2 + Drive v3 API client for AgencyOS.
Handles OAuth URL generation, code exchange, automatic refresh-token rotation,
folder/file listing, and authenticated file downloads into Backblaze B2.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlencode

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.agency_integration import AgencyIntegration
from app.services.google_drive_importer import (
    GoogleDriveImportError,
    ImportedDriveAsset,
)
from app.services.storage_service import save_async_stream

logger = logging.getLogger(__name__)

GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"
GOOGLE_DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files"

GOOGLE_DRIVE_SCOPES = [
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
]


class GoogleDriveOAuthError(ValueError):
    """Raised when Google Drive OAuth configuration or API calls fail."""


def is_google_oauth_configured() -> bool:
    return bool((settings.GOOGLE_CLIENT_ID or "").strip() and (settings.GOOGLE_CLIENT_SECRET or "").strip())


def build_google_oauth_url(agency_id: uuid.UUID, redirect_uri: str) -> str:
    if not is_google_oauth_configured():
        raise GoogleDriveOAuthError(
            "Google Drive OAuth is not configured on the server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)."
        )
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID.strip(),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(GOOGLE_DRIVE_SCOPES),
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": f"gdrive:{agency_id}",
    }
    return f"{GOOGLE_OAUTH_AUTH_URL}?{urlencode(params)}"


async def exchange_google_code(code: str, redirect_uri: str) -> dict[str, Any]:
    if not is_google_oauth_configured():
        raise GoogleDriveOAuthError(
            "Google Drive OAuth is not configured on the server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)."
        )
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            GOOGLE_OAUTH_TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID.strip(),
                "client_secret": settings.GOOGLE_CLIENT_SECRET.strip(),
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
        )
        if resp.status_code >= 400:
            raise GoogleDriveOAuthError(f"Google OAuth code exchange failed: {resp.text}")
        token_data = resp.json()
        access_token = token_data.get("access_token")
        if not access_token:
            raise GoogleDriveOAuthError("Google OAuth response did not include an access_token.")

        email = None
        name = None
        u_resp = await client.get(
            GOOGLE_USERINFO_URL,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if u_resp.status_code == 200:
            u_data = u_resp.json()
            email = u_data.get("email")
            name = u_data.get("name")

        expires_in = int(token_data.get("expires_in") or 3600)
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)

        return {
            "access_token": access_token,
            "refresh_token": token_data.get("refresh_token"),
            "expires_at": expires_at,
            "scopes": token_data.get("scope") or " ".join(GOOGLE_DRIVE_SCOPES),
            "account_email": email,
            "account_name": name,
        }


async def get_valid_access_token(
    integration: AgencyIntegration,
    db: AsyncSession,
) -> str:
    now = datetime.now(timezone.utc)
    expires_at = integration.token_expires_at
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if expires_at and expires_at > (now + timedelta(minutes=2)):
        return integration.access_token

    if not integration.refresh_token:
        return integration.access_token

    if not is_google_oauth_configured():
        raise GoogleDriveOAuthError("Google OAuth credentials are missing on the server.")

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            GOOGLE_OAUTH_TOKEN_URL,
            data={
                "client_id": settings.GOOGLE_CLIENT_ID.strip(),
                "client_secret": settings.GOOGLE_CLIENT_SECRET.strip(),
                "refresh_token": integration.refresh_token,
                "grant_type": "refresh_token",
            },
        )
        if resp.status_code >= 400:
            raise GoogleDriveOAuthError(
                "Google Drive session expired and could not be refreshed. Please reconnect Google Drive in Settings."
            )
        data = resp.json()
        new_token = data.get("access_token")
        if not new_token:
            raise GoogleDriveOAuthError("Failed to refresh Google Drive access token.")

        expires_in = int(data.get("expires_in") or 3600)
        integration.access_token = new_token
        integration.token_expires_at = now + timedelta(seconds=expires_in)
        await db.commit()
        return new_token


async def get_agency_google_drive_token(
    agency_id: uuid.UUID,
    db: AsyncSession,
) -> str | None:
    """Return a valid Google Drive OAuth token for the agency if connected, else None."""
    res = await db.execute(
        select(AgencyIntegration).where(
            AgencyIntegration.agency_id == agency_id,
            AgencyIntegration.provider == "google_drive",
            AgencyIntegration.is_active == True,
        )
    )
    integration = res.scalars().first()
    if not integration:
        return None
    try:
        return await get_valid_access_token(integration, db)
    except Exception as e:
        logger.warning(f"Could not refresh Google Drive token for agency {agency_id}: {e}")
        return None


async def list_drive_files(
    access_token: str,
    folder_id: str | None = None,
    query: str | None = None,
    page_token: str | None = None,
    page_size: int = 40,
) -> dict[str, Any]:
    """List folders and media/document files from connected Google Drive."""
    clauses = ["trashed = false"]
    if query and query.strip():
        escaped = query.strip().replace("'", "\\'")
        clauses.append(f"name contains '{escaped}'")
    elif folder_id and folder_id.strip():
        escaped_id = folder_id.strip().replace("'", "\\'")
        clauses.append(f"'{escaped_id}' in parents")
    else:
        clauses.append("'root' in parents")

    params: dict[str, Any] = {
        "q": " and ".join(clauses),
        "pageSize": min(max(page_size, 1), 100),
        "orderBy": "folder,modifiedTime desc",
        "supportsAllDrives": "true",
        "includeItemsFromAllDrives": "true",
        "fields": "nextPageToken,files(id,name,mimeType,size,modifiedTime,thumbnailLink,iconLink)",
    }
    if page_token:
        params["pageToken"] = page_token

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(
            GOOGLE_DRIVE_FILES_URL,
            params=params,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if resp.status_code == 401:
            raise GoogleDriveOAuthError("Google Drive authorization expired. Please reconnect in Settings.")
        if resp.status_code == 403 and "ACCESS_TOKEN_SCOPE_INSUFFICIENT" in resp.text:
            raise GoogleDriveOAuthError(
                "Google Drive permission was not granted during sign-in. Go to Settings -> Disconnect Google Drive, then Connect again and check the 'See and download all your Google Drive files' box."
            )
        if resp.status_code >= 400:
            raise GoogleDriveOAuthError(f"Google Drive API error ({resp.status_code}): {resp.text}")
        return resp.json()


async def download_authenticated_drive_file(
    access_token: str,
    file_id: str,
    deliverable_id: uuid.UUID,
    allowed_image_only: bool = False,
) -> ImportedDriveAsset:
    """Download a file from Google Drive using OAuth Bearer token and stream into Backblaze B2."""
    headers = {"Authorization": f"Bearer {access_token}"}
    meta_url = f"{GOOGLE_DRIVE_FILES_URL}/{file_id}"
    media_url = f"{GOOGLE_DRIVE_FILES_URL}/{file_id}?alt=media&supportsAllDrives=true"

    async with httpx.AsyncClient(follow_redirects=True, timeout=httpx.Timeout(120.0, connect=20.0)) as client:
        meta_resp = await client.get(
            meta_url,
            params={"supportsAllDrives": "true", "fields": "id,name,mimeType,size"},
            headers=headers,
        )
        if meta_resp.status_code == 404:
            raise GoogleDriveImportError("Google Drive file not found or not accessible to this account.")
        if meta_resp.status_code >= 400:
            raise GoogleDriveImportError(f"Could not read Drive file metadata (HTTP {meta_resp.status_code}).")
        meta = meta_resp.json()
        fname = meta.get("name") or f"drive_{file_id[:12]}"
        ctype = (meta.get("mimeType") or "application/octet-stream").lower()

        if ctype == "application/vnd.google-apps.folder":
            raise GoogleDriveImportError("Folders cannot be imported directly. Open the folder and select files inside it.")

        if allowed_image_only and not (
            ctype.startswith("image/") or fname.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))
        ):
            raise GoogleDriveImportError("Reel cover must be an image file (JPG, PNG, or WEBP).")

        async with client.stream("GET", media_url, headers=headers) as resp:
            if resp.status_code >= 400:
                raise GoogleDriveImportError(f"Google Drive download failed (HTTP {resp.status_code}).")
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
