"""
Deliverable routes — content versioning and file uploads.

Endpoints:
  GET  /agencies/{agency_id}/deliverables/{deliverable_id}
  GET  /agencies/{agency_id}/deliverables/{deliverable_id}/versions
  POST /agencies/{agency_id}/deliverables/{deliverable_id}/versions  (multipart)
  DELETE /agencies/{agency_id}/deliverables/{deliverable_id}/versions/{version_id}
  PATCH /agencies/{agency_id}/deliverables/{deliverable_id}  (status update)
"""
from __future__ import annotations

import asyncio
import logging
from datetime import date
from pathlib import Path
from typing import Literal
import uuid

logger = logging.getLogger(__name__)

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.dependencies import get_current_user, require_agency_member
from app.models.campaign import Campaign
from app.models.client import Client
from app.models.content_version import ContentVersion
from app.models.comment import DeliverableComment
from app.models.deliverable import Deliverable, DeliverableStatus
from app.models.task import Task, TaskStatus
from app.models.user import Membership, User
from app.schemas.comment import CommentCreate, CommentOut
from app.schemas.deliverable import ContentVersionOut, DeliverableDetailOut
from app.schemas.campaign import DeliverableOut, DeliverableUpdate
from app.services.credit_service import IMAGE_GENERATION_CREDIT_COST, precheck_agency_credits
from app.services.storage_service import delete_file, save_file
from app.services.google_drive_importer import (
    GoogleDriveImportError,
    extract_google_drive_file_id,
    import_google_drive_file,
)
from app.services.google_drive_service import (
    download_authenticated_drive_file,
    get_agency_google_drive_token,
)
from app.services.tenant_service import assert_deliverable_belongs_to_agency
from app.services.visual_generation_service import (
    VisualPreset,
    execute_visual_generation_job,
    resolve_preset_dimensions,
)

router = APIRouter(tags=["deliverables"])


class DeliverableStatusUpdate(BaseModel):
    status: DeliverableStatus

ALLOWED_MIME_PREFIXES = ("video/", "image/", "application/", "text/")
ALLOWED_DOCUMENT_EXTENSIONS = (".pdf", ".docx", ".doc", ".txt", ".rtf", ".csv", ".json")
MAX_FILE_SIZE_MB = 500


async def _get_deliverable_or_404(
    deliverable_id: uuid.UUID,
    agency_id: uuid.UUID,
    db: AsyncSession,
) -> Deliverable:
    await assert_deliverable_belongs_to_agency(deliverable_id, agency_id, db)
    result = await db.execute(
        select(Deliverable).where(Deliverable.id == deliverable_id)
    )
    deliverable = result.scalar_one_or_none()
    if deliverable is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deliverable not found.")
    return deliverable


# ---------------------------------------------------------------------------
# GET deliverables list for agency
# ---------------------------------------------------------------------------


@router.get(
    "/agencies/{agency_id}/deliverables",
    response_model=list[DeliverableOut],
)
async def list_agency_deliverables(
    agency_id: uuid.UUID,
    client_id: uuid.UUID | None = Query(None),
    campaign_id: uuid.UUID | None = Query(None),
    month: int | None = Query(None, ge=1, le=12),
    year: int | None = Query(None, ge=2020, le=2050),
    start_date: date | None = Query(None),
    end_date: date | None = Query(None),
    platform: str | None = Query(None),
    deliverable_status: DeliverableStatus | None = Query(None, alias="status"),
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> list[DeliverableOut]:
    """List all deliverables for an agency, with calendar date range, client, campaign, and platform filters."""
    query = (
        select(
            Deliverable,
            Campaign.name.label("campaign_title"),
            Client.id.label("client_id"),
            Client.business_name.label("client_name"),
        )
        .join(Campaign, Deliverable.campaign_id == Campaign.id)
        .join(Client, Campaign.client_id == Client.id)
        .where(Client.agency_id == agency_id)
    )
    if campaign_id:
        query = query.where(Deliverable.campaign_id == campaign_id)
    if client_id:
        query = query.where(Campaign.client_id == client_id)
    if platform and platform.lower() != "all":
        query = query.where(func.lower(Deliverable.platform) == platform.lower())
    if deliverable_status:
        query = query.where(Deliverable.status == deliverable_status)
    effective_cal_date = func.coalesce(Deliverable.scheduled_at, Deliverable.planned_date)
    if start_date:
        query = query.where(effective_cal_date >= start_date)
    if end_date:
        query = query.where(effective_cal_date <= end_date)
    if month and year:
        query = query.where(
            func.extract("month", effective_cal_date) == month,
            func.extract("year", effective_cal_date) == year,
        )
    elif year:
        query = query.where(func.extract("year", effective_cal_date) == year)
        query = query.where(func.extract("year", Deliverable.planned_date) == year)

    query = query.order_by(Deliverable.planned_date.asc().nullslast(), Deliverable.created_at.desc())
    result = await db.execute(query)
    rows = result.all()

    if not rows:
        return []

    deliv_ids = [r[0].id for r in rows]

    # Pre-fetch latest content versions for these deliverables
    cv_res = await db.execute(
        select(ContentVersion)
        .where(ContentVersion.deliverable_id.in_(deliv_ids))
        .order_by(ContentVersion.version_number.desc())
    )
    all_versions = cv_res.scalars().all()
    latest_cv_map: dict[uuid.UUID, ContentVersion] = {}
    for cv in all_versions:
        if cv.deliverable_id not in latest_cv_map:
            latest_cv_map[cv.deliverable_id] = cv

    # Pre-fetch sibling tasks to compute progress
    t_res = await db.execute(
        select(Task).where(Task.deliverable_id.in_(deliv_ids))
    )
    all_tasks = t_res.scalars().all()
    tasks_map: dict[uuid.UUID, list[Task]] = {}
    for t in all_tasks:
        tasks_map.setdefault(t.deliverable_id, []).append(t)

    out: list[DeliverableOut] = []
    for d, camp_title, c_id, c_name in rows:
        item = DeliverableOut.model_validate(d)
        item.campaign_title = camp_title
        item.client_id = c_id
        item.client_name = c_name

        # Attach latest asset details
        latest_cv = latest_cv_map.get(d.id)
        if latest_cv:
            item.latest_caption = latest_cv.caption
            item.latest_asset_url = f"/uploads/{latest_cv.storage_key}"
            item.latest_file_type = latest_cv.file_type

        # Attach tasks metrics
        d_tasks = tasks_map.get(d.id, [])
        item.tasks_count = len(d_tasks)
        item.tasks_completed_count = sum(1 for t in d_tasks if t.status in (TaskStatus.approved, TaskStatus.done))

        out.append(item)

    return out


# ---------------------------------------------------------------------------
# GET deliverable detail
# ---------------------------------------------------------------------------


@router.get(
    "/agencies/{agency_id}/deliverables/{deliverable_id}",
    response_model=DeliverableDetailOut,
)
async def get_deliverable(
    agency_id: uuid.UUID,
    deliverable_id: uuid.UUID,
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> DeliverableDetailOut:
    """Return a deliverable and its full content version history."""
    deliverable = await _get_deliverable_or_404(deliverable_id, agency_id, db)
    res = await db.execute(
        select(Deliverable)
        .options(
            selectinload(Deliverable.tasks),
            selectinload(Deliverable.comments),
            selectinload(Deliverable.content_versions),
        )
        .where(Deliverable.id == deliverable.id)
    )
    deliverable = res.scalar_one()
    return DeliverableDetailOut.model_validate(deliverable)


# ---------------------------------------------------------------------------
# GET versions list
# ---------------------------------------------------------------------------


@router.get(
    "/agencies/{agency_id}/deliverables/{deliverable_id}/versions",
    response_model=list[ContentVersionOut],
)
async def list_versions(
    agency_id: uuid.UUID,
    deliverable_id: uuid.UUID,
    task_id: uuid.UUID | None = Query(None),
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> list[ContentVersionOut]:
    """List all content versions for a deliverable, optionally filtered by task."""
    await assert_deliverable_belongs_to_agency(deliverable_id, agency_id, db)
    query = (
        select(ContentVersion)
        .where(ContentVersion.deliverable_id == deliverable_id)
        .order_by(ContentVersion.version_number)
    )
    if task_id is not None:
        query = query.where(ContentVersion.task_id == task_id)
    result = await db.execute(query)
    versions = result.scalars().all()
    return [ContentVersionOut.model_validate(v) for v in versions]


# ---------------------------------------------------------------------------
# POST upload a new version
# ---------------------------------------------------------------------------


@router.post(
    "/agencies/{agency_id}/deliverables/{deliverable_id}/versions",
    response_model=ContentVersionOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_version(
    agency_id: uuid.UUID,
    deliverable_id: uuid.UUID,
    file: UploadFile | None = File(None),
    files: list[UploadFile] | None = File(None),
    drive_url: str | None = Form(None),
    drive_urls: list[str] | None = Form(None),
    drive_file_ids: list[str] | None = Form(None),
    caption: str | None = Form(None),
    notes: str | None = Form(None),
    task_id: uuid.UUID | None = Form(None),
    membership: Membership = Depends(require_agency_member),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContentVersionOut:
    """
    Upload a new content version for a deliverable.
    Supports a single file (`file`), 2-10 slide carousel (`files`), or shared Google Drive links (`drive_url`/`drive_urls`).
    Automatically increments version_number.
    Also bumps deliverable status → in_production if still not_started.
    """
    await assert_deliverable_belongs_to_agency(deliverable_id, agency_id, db)

    upload_list: list[UploadFile] = []
    if files:
        upload_list.extend([f for f in files if f and f.filename])
    if file and file.filename:
        upload_list.append(file)

    drive_link_list: list[str] = []
    for raw_entry in ([drive_url] if drive_url else []) + (drive_urls or []):
        for line in str(raw_entry).splitlines():
            cleaned = line.strip()
            if cleaned:
                drive_link_list.append(cleaned)

    drive_file_id_list = [fid.strip() for fid in (drive_file_ids or []) if fid and fid.strip()]
    total_assets = len(upload_list) + len(drive_link_list) + len(drive_file_id_list)
    if total_assets == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please attach at least one file or paste a Google Drive link.",
        )
    if total_assets > 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A carousel version supports up to 10 items.",
        )

    for uf in upload_list:
        suffix = Path(uf.filename or "").suffix.lower()
        is_valid_type = (
            not uf.content_type
            or any(uf.content_type.startswith(prefix) for prefix in ALLOWED_MIME_PREFIXES)
            or suffix in ALLOWED_DOCUMENT_EXTENSIONS
        )
        if not is_valid_type:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file format '{uf.filename}'. Please upload video, image, PDF, Word doc, or text files.",
            )

    # Validate task if provided
    if task_id is not None:
        task = await db.get(Task, task_id)
        if not task or task.deliverable_id != deliverable_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Specified task does not belong to this deliverable.",
            )
        # Advance task status if currently in todo or backlog
        if task.status in (TaskStatus.todo, TaskStatus.backlog):
            task.status = TaskStatus.in_progress

    # Count existing versions to determine new version_number
    count_result = await db.execute(
        select(func.count()).where(ContentVersion.deliverable_id == deliverable_id)
    )
    version_number = (count_result.scalar() or 0) + 1

    saved_items: list[dict[str, object]] = []
    primary_checksum = ""
    total_size = 0
    for idx, uf in enumerate(upload_list):
        s_key, c_sum, f_size = await save_file(uf, deliverable_id)
        if not primary_checksum:
            primary_checksum = c_sum
        total_size += f_size or 0
        saved_items.append({
            "storage_key": s_key,
            "file_name": uf.filename or f"upload_{idx + 1}",
            "file_type": uf.content_type,
            "file_size_bytes": f_size,
        })

    drive_token: str | None = None
    if drive_link_list or drive_file_id_list:
        drive_token = await get_agency_google_drive_token(agency_id, db)

    for idx, fid in enumerate(drive_file_id_list):
        if not drive_token:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Google Drive is not connected. Connect it in Settings -> Integrations.",
            )
        try:
            imported = await download_authenticated_drive_file(drive_token, fid, deliverable_id)
        except GoogleDriveImportError as e:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
        if not primary_checksum:
            primary_checksum = imported.checksum_sha256
        total_size += imported.file_size_bytes or 0
        saved_items.append({
            "storage_key": imported.storage_key,
            "file_name": imported.file_name or f"drive_file_{idx + 1}",
            "file_type": imported.content_type,
            "file_size_bytes": imported.file_size_bytes,
        })

    for idx, d_url in enumerate(drive_link_list):
        try:
            fid = extract_google_drive_file_id(d_url)
            if drive_token and fid:
                try:
                    imported = await download_authenticated_drive_file(drive_token, fid, deliverable_id)
                except GoogleDriveImportError:
                    imported = await import_google_drive_file(d_url, deliverable_id)
            else:
                imported = await import_google_drive_file(d_url, deliverable_id)
        except GoogleDriveImportError as e:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
        if not primary_checksum:
            primary_checksum = imported.checksum_sha256
        total_size += imported.file_size_bytes or 0
        saved_items.append({
            "storage_key": imported.storage_key,
            "file_name": imported.file_name or f"drive_asset_{idx + 1}",
            "file_type": imported.content_type,
            "file_size_bytes": imported.file_size_bytes,
        })

    first_item = saved_items[0]
    carousel_payload = saved_items if len(saved_items) >= 2 else None

    content_version = ContentVersion(
        id=uuid.uuid4(),
        deliverable_id=deliverable_id,
        task_id=task_id,
        version_number=version_number,
        storage_key=str(first_item["storage_key"]),
        file_name=(
            f"Carousel ({len(saved_items)} slides)"
            if carousel_payload
            else str(first_item["file_name"])
        ),
        file_type=(
            "multipart/carousel"
            if carousel_payload
            else (str(first_item["file_type"]) if first_item["file_type"] else None)
        ),
        file_size_bytes=total_size,
        checksum_sha256=primary_checksum,
        caption=caption,
        notes=notes,
        carousel_items=carousel_payload,
        uploaded_by_id=current_user.id,
    )
    db.add(content_version)

    # Bump deliverable status if still at not_started
    deliv_result = await db.execute(
        select(Deliverable).where(Deliverable.id == deliverable_id)
    )
    deliverable = deliv_result.scalar_one_or_none()
    if deliverable and deliverable.status == DeliverableStatus.not_started:
        deliverable.status = DeliverableStatus.in_production

    await db.commit()
    await db.refresh(content_version)
    return ContentVersionOut.model_validate(content_version)


# ---------------------------------------------------------------------------
# POST generate AI visual asset asynchronously (NVIDIA Flux-3-Image-Klein -> S3/B2)
# ---------------------------------------------------------------------------


class GenerateVisualRequest(BaseModel):
    preset: VisualPreset = "portrait_4_5"
    prompt: str | None = Field(None, max_length=1500)
    slide_index: int | None = Field(None, ge=1, le=20)
    steps: int = Field(35, ge=1, le=50)
    task_id: uuid.UUID | None = None


class GenerateVisualAcceptedOut(BaseModel):
    status: Literal["queued"] = "queued"
    job_id: str
    deliverable_id: uuid.UUID
    preset: VisualPreset
    width: int
    height: int
    credit_cost: int
    credits_available: int


@router.post(
    "/agencies/{agency_id}/deliverables/{deliverable_id}/generate-visual",
    response_model=GenerateVisualAcceptedOut,
    status_code=status.HTTP_202_ACCEPTED,
)
async def generate_deliverable_visual(
    agency_id: uuid.UUID,
    deliverable_id: uuid.UUID,
    payload: GenerateVisualRequest,
    _: Membership = Depends(require_agency_member),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GenerateVisualAcceptedOut:
    """
    Pre-check agency credits, validate Flux Klein resolution preset (1024x1024, 896x1120, or 768x1360),
    and queue asynchronous visual generation uploaded strictly to remote S3/B2 storage.
    """
    await _get_deliverable_or_404(deliverable_id, agency_id, db)

    if payload.task_id is not None:
        task = await db.get(Task, payload.task_id)
        if not task or task.deliverable_id != deliverable_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Specified task does not belong to this deliverable.",
            )

    try:
        width, height, _label = resolve_preset_dimensions(payload.preset)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))

    credits_available = await precheck_agency_credits(
        agency_id=agency_id,
        required_credits=IMAGE_GENERATION_CREDIT_COST,
        db=db,
    )

    job_id = uuid.uuid4().hex
    asyncio.create_task(
        execute_visual_generation_job(
            job_id=job_id,
            agency_id=agency_id,
            deliverable_id=deliverable_id,
            user_id=current_user.id,
            preset=payload.preset,
            raw_prompt=payload.prompt,
            slide_index=payload.slide_index,
            steps=payload.steps,
            task_id=payload.task_id,
        )
    )

    return GenerateVisualAcceptedOut(
        status="queued",
        job_id=job_id,
        deliverable_id=deliverable_id,
        preset=payload.preset,
        width=width,
        height=height,
        credit_cost=IMAGE_GENERATION_CREDIT_COST,
        credits_available=credits_available,
    )


# ---------------------------------------------------------------------------
# DELETE a version
# ---------------------------------------------------------------------------


@router.delete(
    "/agencies/{agency_id}/deliverables/{deliverable_id}/versions/{version_id}",
    status_code=status.HTTP_200_OK,
)
async def delete_version(
    agency_id: uuid.UUID,
    deliverable_id: uuid.UUID,
    version_id: uuid.UUID,
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a specific content version and its stored file."""
    await assert_deliverable_belongs_to_agency(deliverable_id, agency_id, db)
    result = await db.execute(
        select(ContentVersion).where(
            ContentVersion.id == version_id,
            ContentVersion.deliverable_id == deliverable_id,
        )
    )
    version = result.scalar_one_or_none()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found.")

    delete_file(version.storage_key)
    await db.delete(version)
    await db.commit()


# ---------------------------------------------------------------------------
# PATCH deliverable status
# ---------------------------------------------------------------------------


@router.patch(
    "/agencies/{agency_id}/deliverables/{deliverable_id}",
    response_model=DeliverableOut,
)
async def update_deliverable(
    agency_id: uuid.UUID,
    deliverable_id: uuid.UUID,
    payload: DeliverableUpdate,
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> DeliverableOut:
    """Update deliverable status, scheduled date, or planned calendar date."""
    deliverable = await _get_deliverable_or_404(deliverable_id, agency_id, db)

    # 1. Update planned_date if provided (Rescheduling on Content Calendar)
    if payload.planned_date is not None:
        deliverable.planned_date = payload.planned_date
        # Stagger sibling task deadlines backward from the new planned date
        tasks_res = await db.execute(
            select(Task).where(Task.deliverable_id == deliverable.id)
        )
        tasks = tasks_res.scalars().all()
        if tasks:
            from datetime import timedelta
            for t in tasks:
                t_type = (t.task_type or "").lower()
                if any(w in t_type for w in ["script", "copy", "writing"]):
                    t.due_date = payload.planned_date - timedelta(days=4)
                elif any(w in t_type for w in ["shoot", "film"]):
                    t.due_date = payload.planned_date - timedelta(days=2)
                elif any(w in t_type for w in ["edit", "design", "motion"]):
                    t.due_date = payload.planned_date - timedelta(days=1)
                else:
                    t.due_date = payload.planned_date

    # 2. Update scheduled_at if provided
    if payload.scheduled_at is not None:
        deliverable.scheduled_at = payload.scheduled_at
    if payload.scheduled_timezone is not None:
        deliverable.scheduled_timezone = payload.scheduled_timezone
    if payload.title is not None and payload.title.strip():
        deliverable.title = payload.title.strip()

    # 3. Synchronize status if provided
    previous_status = deliverable.status
    if payload.status is not None:
        deliverable.status = payload.status

        # Synchronize linked tasks (preserve production stages when reviewing/approving)
        task_map = {
            DeliverableStatus.not_started: TaskStatus.todo,
            DeliverableStatus.in_production: TaskStatus.in_progress,
            DeliverableStatus.internal_review: TaskStatus.internal_review,
            DeliverableStatus.client_review: TaskStatus.client_review,
            DeliverableStatus.changes_requested: TaskStatus.changes_requested,
            DeliverableStatus.approved: TaskStatus.approved,
        }
        if deliverable.status in task_map:
            tasks_res = await db.execute(
                select(Task).where(Task.deliverable_id == deliverable.id)
            )
            tasks = tasks_res.scalars().all()
            if deliverable.status in (
                DeliverableStatus.internal_review,
                DeliverableStatus.client_review,
                DeliverableStatus.changes_requested,
                DeliverableStatus.approved,
            ):
                review_tasks = [t for t in tasks if t.task_type in ("approval", "review")]
                if review_tasks:
                    for t in review_tasks:
                        t.status = task_map[deliverable.status]
                else:
                    for t in tasks:
                        t.status = task_map[deliverable.status]
            else:
                for t in tasks:
                    t.status = task_map[deliverable.status]

    # 4. Automation: When moved into client_review, auto-create magic link & email client if email provider is configured
    if (
        payload.status == DeliverableStatus.client_review
        and previous_status != DeliverableStatus.client_review
        and deliverable.campaign
        and deliverable.campaign.client
    ):
        try:
            from app.services.email_service import is_email_configured
            from app.routers.review import send_deliverable_review_invite
            if is_email_configured():
                await send_deliverable_review_invite(
                    deliverable=deliverable,
                    client=deliverable.campaign.client,
                    agency_id=agency_id,
                    created_by_id=None,
                    db=db,
                )
        except Exception as mail_exc:
            logger.warning("Auto client-review magic link email failed (non-blocking): %s", mail_exc)

    await db.commit()
    await db.refresh(deliverable)
    out = DeliverableOut.model_validate(deliverable)
    if deliverable.campaign:
        out.campaign_title = deliverable.campaign.name
        if deliverable.campaign.client:
            out.client_id = deliverable.campaign.client.id
            out.client_name = deliverable.campaign.client.business_name
    return out


# ---------------------------------------------------------------------------
# Comments
# ---------------------------------------------------------------------------


@router.post(
    "/agencies/{agency_id}/deliverables/{deliverable_id}/comments",
    response_model=CommentOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_deliverable_comment(
    agency_id: uuid.UUID,
    deliverable_id: uuid.UUID,
    payload: CommentCreate,
    membership: Membership = Depends(require_agency_member),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CommentOut:
    """Post an internal or client-facing comment on a deliverable."""
    await assert_deliverable_belongs_to_agency(deliverable_id, agency_id, db)

    comment = DeliverableComment(
        id=uuid.uuid4(),
        deliverable_id=deliverable_id,
        content_version_id=payload.content_version_id,
        author_id=current_user.id,
        message=payload.message,
        is_internal=payload.is_internal,
    )
    db.add(comment)
    await db.commit()
    await db.refresh(comment)

    return CommentOut(
        id=comment.id,
        deliverable_id=comment.deliverable_id,
        content_version_id=comment.content_version_id,
        author_id=comment.author_id,
        author_name=current_user.full_name or current_user.email,
        author_role=membership.role.value,
        message=comment.message,
        is_internal=comment.is_internal,
        created_at=comment.created_at,
    )


@router.delete(
    "/agencies/{agency_id}/deliverables/{deliverable_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_deliverable(
    agency_id: uuid.UUID,
    deliverable_id: uuid.UUID,
    delete_from_facebook: bool = Query(default=False),
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """
    Permanently delete a deliverable and its cascaded child records (tasks, versions,
    comments, publication jobs, review tokens) from Breiva.

    If `delete_from_facebook=true` and the deliverable has a linked Facebook Page post,
    attempts to delete that post via Meta Graph API first.
    """
    deliverable = await _get_deliverable_or_404(deliverable_id, agency_id, db)

    if delete_from_facebook and deliverable.external_post_id:
        raw_ext_id = deliverable.external_post_id.strip()
        fb_post_id: str | None = None
        if "fb:" in raw_ext_id or "ig:" in raw_ext_id:
            for part in raw_ext_id.split(","):
                part = part.strip()
                if part.startswith("fb:"):
                    fb_post_id = part.replace("fb:", "").strip()
        elif "facebook" in (deliverable.publishing_platform or deliverable.platform or "").lower():
            fb_post_id = raw_ext_id

        if fb_post_id:
            from app.models.client_social_account import ClientSocialAccount
            from app.services.meta_publisher import delete_facebook_page_post

            campaign_res = await db.execute(select(Campaign).where(Campaign.id == deliverable.campaign_id))
            campaign = campaign_res.scalar_one_or_none()
            if campaign:
                acc_res = await db.execute(
                    select(ClientSocialAccount).where(
                        ClientSocialAccount.client_id == campaign.client_id,
                        ClientSocialAccount.platform == "facebook",
                        ClientSocialAccount.is_active.is_(True),
                    )
                )
                fb_account = acc_res.scalar_one_or_none()
                if fb_account and fb_account.access_token:
                    try:
                        await delete_facebook_page_post(
                            access_token=fb_account.access_token,
                            post_id=fb_post_id,
                        )
                    except Exception as exc:
                        logger.warning(f"Failed to delete Facebook post {fb_post_id} during deliverable delete: {exc}")

    # Best-effort cleanup of stored media files for content versions
    versions_res = await db.execute(
        select(ContentVersion).where(ContentVersion.deliverable_id == deliverable_id)
    )
    for version in versions_res.scalars().all():
        if getattr(version, "storage_key", None):
            try:
                delete_file(version.storage_key)
            except Exception as exc:
                logger.warning(f"Could not delete file {version.storage_key}: {exc}")

    await db.delete(deliverable)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

