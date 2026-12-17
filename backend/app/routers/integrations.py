from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.dependencies import require_agency_member, require_role
from app.models.agency_integration import AgencyIntegration
from app.models.user import Membership, RoleEnum
from app.services.google_drive_service import (
    GoogleDriveOAuthError,
    build_google_oauth_url,
    exchange_google_code,
    get_valid_access_token,
    is_google_oauth_configured,
    list_drive_files,
)

router = APIRouter(
    prefix="/agencies/{agency_id}/integrations",
    tags=["integrations"],
)


class GoogleDriveCallbackRequest(BaseModel):
    code: str
    redirect_uri: str


class GoogleDriveStatusResponse(BaseModel):
    connected: bool
    configured: bool
    account_email: str | None = None
    account_name: str | None = None
    updated_at: str | None = None


@router.get("/google-drive/status", response_model=GoogleDriveStatusResponse)
async def google_drive_status(
    agency_id: uuid.UUID,
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> GoogleDriveStatusResponse:
    res = await db.execute(
        select(AgencyIntegration).where(
            AgencyIntegration.agency_id == agency_id,
            AgencyIntegration.provider == "google_drive",
            AgencyIntegration.is_active == True,
        )
    )
    integration = res.scalars().first()
    return GoogleDriveStatusResponse(
        connected=bool(integration),
        configured=is_google_oauth_configured(),
        account_email=integration.account_email if integration else None,
        account_name=integration.account_name if integration else None,
        updated_at=integration.updated_at.isoformat() if integration and integration.updated_at else None,
    )


@router.get("/google-drive/auth-url")
async def google_drive_auth_url(
    agency_id: uuid.UUID,
    redirect_uri: str = Query(...),
    _: Membership = Depends(require_role(RoleEnum.owner, RoleEnum.manager)),
) -> dict[str, str]:
    try:
        url = build_google_oauth_url(agency_id, redirect_uri)
        return {"auth_url": url}
    except GoogleDriveOAuthError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/google-drive/callback", response_model=GoogleDriveStatusResponse)
async def google_drive_callback(
    agency_id: uuid.UUID,
    payload: GoogleDriveCallbackRequest,
    _: Membership = Depends(require_role(RoleEnum.owner, RoleEnum.manager)),
    db: AsyncSession = Depends(get_db),
) -> GoogleDriveStatusResponse:
    try:
        token_info = await exchange_google_code(payload.code, payload.redirect_uri)
    except GoogleDriveOAuthError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    granted_scopes = str(token_info.get("scopes") or "")
    if "drive" not in granted_scopes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google Drive permission was not granted. Please click 'Connect Google Drive' again and check the 'See and download all your Google Drive files' checkbox.",
        )

    res = await db.execute(
        select(AgencyIntegration).where(
            AgencyIntegration.agency_id == agency_id,
            AgencyIntegration.provider == "google_drive",
        )
    )
    existing = res.scalars().first()

    if existing:
        existing.access_token = token_info["access_token"]
        if token_info.get("refresh_token"):
            existing.refresh_token = token_info["refresh_token"]
        existing.token_expires_at = token_info.get("expires_at")
        existing.scopes = token_info.get("scopes")
        existing.account_email = token_info.get("account_email")
        existing.account_name = token_info.get("account_name")
        existing.is_active = True
        integration = existing
    else:
        integration = AgencyIntegration(
            agency_id=agency_id,
            provider="google_drive",
            access_token=token_info["access_token"],
            refresh_token=token_info.get("refresh_token"),
            token_expires_at=token_info.get("expires_at"),
            scopes=token_info.get("scopes"),
            account_email=token_info.get("account_email"),
            account_name=token_info.get("account_name"),
            is_active=True,
        )
        db.add(integration)

    await db.commit()
    await db.refresh(integration)
    return GoogleDriveStatusResponse(
        connected=True,
        configured=is_google_oauth_configured(),
        account_email=integration.account_email,
        account_name=integration.account_name,
        updated_at=integration.updated_at.isoformat() if integration.updated_at else None,
    )


@router.delete("/google-drive", response_model=GoogleDriveStatusResponse)
async def disconnect_google_drive(
    agency_id: uuid.UUID,
    _: Membership = Depends(require_role(RoleEnum.owner, RoleEnum.manager)),
    db: AsyncSession = Depends(get_db),
) -> GoogleDriveStatusResponse:
    res = await db.execute(
        select(AgencyIntegration).where(
            AgencyIntegration.agency_id == agency_id,
            AgencyIntegration.provider == "google_drive",
        )
    )
    integration = res.scalars().first()
    if integration:
        await db.delete(integration)
        await db.commit()

    return GoogleDriveStatusResponse(
        connected=False,
        configured=is_google_oauth_configured(),
    )


@router.get("/google-drive/files")
async def google_drive_list_files(
    agency_id: uuid.UUID,
    folder_id: str | None = Query(None),
    q: str | None = Query(None),
    page_token: str | None = Query(None),
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    res = await db.execute(
        select(AgencyIntegration).where(
            AgencyIntegration.agency_id == agency_id,
            AgencyIntegration.provider == "google_drive",
            AgencyIntegration.is_active == True,
        )
    )
    integration = res.scalars().first()
    if not integration:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Google Drive is not connected. Connect it in Settings -> Integrations.",
        )

    try:
        access_token = await get_valid_access_token(integration, db)
        data = await list_drive_files(
            access_token=access_token,
            folder_id=folder_id,
            query=q,
            page_token=page_token,
        )
        return {
            "files": data.get("files", []),
            "next_page_token": data.get("nextPageToken"),
        }
    except GoogleDriveOAuthError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
