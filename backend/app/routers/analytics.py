from __future__ import annotations

from datetime import datetime, timezone
import logging
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.dependencies import require_agency_member
from app.models.agency import Agency
from app.models.approval import Approval, ApprovalDecision
from app.models.campaign import Campaign
from app.models.client import Client
from app.models.content_version import ContentVersion
from app.models.deliverable import Deliverable, DeliverableStatus
from app.models.historical_post import ClientHistoricalPost
from app.models.report_token import ReportToken
from app.models.social_comment import CommentSentiment, EngagementStatus, SocialComment
from app.models.user import Membership
from app.schemas.analytics import (
    BackfillRequest,
    BackfillResponse,
    ClientAnalyticsBenchmarksOut,
    HistoricalPostOut,
)
from app.services.analytics_engine import (
    compute_client_benchmarks,
    ingest_client_social_history,
)
from app.services.tenant_service import get_client_for_agency

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/agencies/{agency_id}/clients/{client_id}/analytics",
    tags=["analytics"],
)


@router.post("/backfill", response_model=BackfillResponse)
async def trigger_historical_backfill(
    agency_id: uuid.UUID,
    client_id: uuid.UUID,
    payload: BackfillRequest | None = None,
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> BackfillResponse:
    """
    Ingests past 90-180 days (up to 100+ posts) from connected Meta accounts
    (Instagram Business Profile & Facebook Page), computes baseline metrics,
    identifies top 10% winning outliers, and feeds patterns to Campaign Studio.
    """
    await get_client_for_agency(client_id, agency_id, db)
    req = payload or BackfillRequest()
    try:
        summary = await ingest_client_social_history(
            db=db,
            client_id=client_id,
            limit=req.limit,
            days=req.days,
        )
        return BackfillResponse(
            success=summary.get("success", True),
            client_id=client_id,
            posts_ingested=summary.get("posts_ingested", 0),
            posts_updated=summary.get("posts_updated", 0),
            total_historical_posts=summary.get("total_historical_posts", 0),
            top_outliers_identified=summary.get("top_outliers_identified", 0),
            dominant_format=summary.get("dominant_format", "UNKNOWN"),
            baseline_engagement_rate=summary.get("baseline_engagement_rate", 0.0),
            message=summary.get("message", "Ingestion completed successfully."),
        )
    except Exception as e:
        logger.exception(f"Error during social backfill for client {client_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to ingest historical posts: {str(e)}",
        )


@router.get("/benchmarks", response_model=ClientAnalyticsBenchmarksOut)
async def get_client_analytics_benchmarks(
    agency_id: uuid.UUID,
    client_id: uuid.UUID,
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> ClientAnalyticsBenchmarksOut:
    """
    Returns comprehensive benchmark metrics, format win-rates, top 10% winning outlier
    posts, and extracted creative angles computed from the client's historical posts.
    """
    await get_client_for_agency(client_id, agency_id, db)
    return await compute_client_benchmarks(client_id=client_id, db=db)


@router.get("/historical-posts", response_model=list[HistoricalPostOut])
async def list_client_historical_posts(
    agency_id: uuid.UUID,
    client_id: uuid.UUID,
    format: str | None = Query(None, description="Filter by deliverable format: reel, carousel, single_image, status"),
    platform: str | None = Query(None, description="Filter by platform: instagram, facebook"),
    is_outlier: bool | None = Query(None, description="Filter only top 10% outlier posts"),
    sort_by: str = Query("published_at", description="Sort by: published_at or engagement_rate"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> list[HistoricalPostOut]:
    """
    Lists ingested historical posts for this client with filtering by format,
    platform, outlier status, and sorting.
    """
    await get_client_for_agency(client_id, agency_id, db)
    stmt = select(ClientHistoricalPost).where(ClientHistoricalPost.client_id == client_id)

    if format:
        stmt = stmt.where(ClientHistoricalPost.deliverable_format == format.lower())
    if platform:
        stmt = stmt.where(ClientHistoricalPost.platform == platform.lower())
    if is_outlier is not None:
        stmt = stmt.where(ClientHistoricalPost.is_outlier == is_outlier)

    if sort_by == "engagement_rate":
        stmt = stmt.order_by(desc(ClientHistoricalPost.engagement_rate), desc(ClientHistoricalPost.published_at))
    else:
        stmt = stmt.order_by(desc(ClientHistoricalPost.published_at).nullslast())

    stmt = stmt.offset(offset).limit(limit)
    res = await db.execute(stmt)
    posts = list(res.scalars().all())
    return [HistoricalPostOut.model_validate(p) for p in posts]


# ---------------------------------------------------------------------------
# Agency Execution Velocity + Community Sentiment Overview & Shareable Reports
# ---------------------------------------------------------------------------

class ExecutionMetricsOut(BaseModel):
    total_deliverables: int = 0
    published_count: int = 0
    scheduled_count: int = 0
    approved_count: int = 0
    in_review_count: int = 0
    changes_requested_count: int = 0
    on_time_rate: float = 0.0
    revision_rate: float = 0.0
    avg_approval_hours: float | None = None


class SentimentMetricsOut(BaseModel):
    total_comments: int = 0
    positive_count: int = 0
    neutral_count: int = 0
    negative_count: int = 0
    replied_count: int = 0
    reply_rate: float = 0.0


class ClientAnalyticsOverviewOut(BaseModel):
    execution: ExecutionMetricsOut
    sentiment: SentimentMetricsOut


class ShareReportRequest(BaseModel):
    month: int
    year: int


class ShareReportOut(BaseModel):
    token: str
    share_url: str
    views_count: int
    month: int
    year: int


class PublicReportPostOut(BaseModel):
    id: uuid.UUID
    title: str
    platform: str
    deliverable_type: str
    published_at: datetime | None = None
    live_post_url: str | None = None
    likes_count: int = 0
    comments_count: int = 0
    shares_count: int = 0
    reach_count: int = 0


class PublicClientReportOut(BaseModel):
    token: str
    client_name: str
    agency_name: str | None = None
    agency_logo_url: str | None = None
    agency_brand_color: str | None = None
    month: int
    year: int
    views_count: int
    execution: ExecutionMetricsOut
    sentiment: SentimentMetricsOut
    top_posts: list[PublicReportPostOut] = []


async def _compute_client_overview(client_id: uuid.UUID, db: AsyncSession) -> ClientAnalyticsOverviewOut:
    deliv_res = await db.execute(
        select(Deliverable)
        .join(Campaign, Deliverable.campaign_id == Campaign.id)
        .where(Campaign.client_id == client_id)
    )
    deliverables = deliv_res.scalars().all()

    total = len(deliverables)
    published = sum(1 for d in deliverables if d.status == DeliverableStatus.published)
    scheduled = sum(1 for d in deliverables if d.status == DeliverableStatus.scheduled)
    approved = sum(1 for d in deliverables if d.status == DeliverableStatus.approved)
    in_review = sum(1 for d in deliverables if d.status == DeliverableStatus.client_review)
    changes_req = sum(1 for d in deliverables if d.status == DeliverableStatus.changes_requested)

    planned_with_date = [d for d in deliverables if d.planned_date is not None and d.status in (DeliverableStatus.published, DeliverableStatus.scheduled)]
    on_time = 0
    for d in planned_with_date:
        ref_dt = d.published_at or d.scheduled_at
        if ref_dt and ref_dt.date() <= d.planned_date:
            on_time += 1
    on_time_rate = round((on_time / len(planned_with_date)) * 100, 1) if planned_with_date else (100.0 if (published + scheduled) > 0 else 0.0)

    deliv_ids = [d.id for d in deliverables]
    avg_approval_hours: float | None = None
    revision_rate = 0.0
    if deliv_ids:
        app_res = await db.execute(
            select(Approval, ContentVersion.deliverable_id, Deliverable.created_at)
            .join(ContentVersion, Approval.content_version_id == ContentVersion.id)
            .join(Deliverable, ContentVersion.deliverable_id == Deliverable.id)
            .where(ContentVersion.deliverable_id.in_(deliv_ids))
        )
        rows = app_res.all()
        approval_hours = []
        revised_ids = set()
        for app_row, d_id, d_created in rows:
            if app_row.decision == ApprovalDecision.changes_requested:
                revised_ids.add(d_id)
            elif app_row.decision == ApprovalDecision.approved and app_row.reviewed_at and d_created:
                diff = (app_row.reviewed_at - d_created).total_seconds() / 3600.0
                if diff >= 0:
                    approval_hours.append(diff)
        if approval_hours:
            avg_approval_hours = round(sum(approval_hours) / len(approval_hours), 1)
        revision_rate = round((len(revised_ids) / total) * 100, 1) if total else 0.0

    # Sentiment & Inbox SLA
    comm_res = await db.execute(
        select(SocialComment).where(SocialComment.client_id == client_id)
    )
    comments = comm_res.scalars().all()
    total_c = len(comments)
    pos_c = sum(1 for c in comments if c.sentiment == CommentSentiment.positive)
    neu_c = sum(1 for c in comments if c.sentiment in (CommentSentiment.neutral, CommentSentiment.inquiry))
    neg_c = sum(1 for c in comments if c.sentiment == CommentSentiment.complaint)
    rep_c = sum(
        1
        for c in comments
        if c.status in (EngagementStatus.replied, EngagementStatus.resolved)
        or getattr(c, "replied_at", None) is not None
        or getattr(c, "reply_text", None)
    )
    reply_rate = round((rep_c / total_c) * 100, 1) if total_c else 0.0

    return ClientAnalyticsOverviewOut(
        execution=ExecutionMetricsOut(
            total_deliverables=total,
            published_count=published,
            scheduled_count=scheduled,
            approved_count=approved,
            in_review_count=in_review,
            changes_requested_count=changes_req,
            on_time_rate=on_time_rate,
            revision_rate=revision_rate,
            avg_approval_hours=avg_approval_hours,
        ),
        sentiment=SentimentMetricsOut(
            total_comments=total_c,
            positive_count=pos_c,
            neutral_count=neu_c,
            negative_count=neg_c,
            replied_count=rep_c,
            reply_rate=reply_rate,
        ),
    )


@router.get("/overview", response_model=ClientAnalyticsOverviewOut)
async def get_client_analytics_overview(
    agency_id: uuid.UUID,
    client_id: uuid.UUID,
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> ClientAnalyticsOverviewOut:
    await get_client_for_agency(client_id, agency_id, db)
    return await _compute_client_overview(client_id, db)


@router.post("/share-report", response_model=ShareReportOut)
async def create_or_get_share_report_token(
    agency_id: uuid.UUID,
    client_id: uuid.UUID,
    payload: ShareReportRequest,
    _: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> ShareReportOut:
    await get_client_for_agency(client_id, agency_id, db)
    existing_res = await db.execute(
        select(ReportToken).where(
            ReportToken.agency_id == agency_id,
            ReportToken.client_id == client_id,
            ReportToken.month == payload.month,
            ReportToken.year == payload.year,
            ReportToken.is_active.is_(True),
        )
    )
    rt = existing_res.scalars().first()
    if not rt:
        rt = ReportToken(
            id=uuid.uuid4(),
            agency_id=agency_id,
            client_id=client_id,
            month=payload.month,
            year=payload.year,
        )
        db.add(rt)
        await db.commit()
        await db.refresh(rt)

    return ShareReportOut(
        token=rt.token,
        share_url=f"/reports/{rt.token}",
        views_count=rt.views_count,
        month=rt.month,
        year=rt.year,
    )


public_router = APIRouter(tags=["public-reports"])


@public_router.get("/public/reports/{token}", response_model=PublicClientReportOut)
async def get_public_client_report(
    token: str,
    db: AsyncSession = Depends(get_db),
) -> PublicClientReportOut:
    res = await db.execute(
        select(ReportToken, Client, Agency)
        .join(Client, ReportToken.client_id == Client.id)
        .join(Agency, ReportToken.agency_id == Agency.id)
        .where(ReportToken.token == token, ReportToken.is_active.is_(True))
    )
    row = res.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report link is invalid or revoked.")

    rt, client, agency = row
    rt.views_count += 1
    await db.commit()

    overview = await _compute_client_overview(client.id, db)

    posts_res = await db.execute(
        select(Deliverable)
        .join(Campaign, Deliverable.campaign_id == Campaign.id)
        .where(
            Campaign.client_id == client.id,
            Deliverable.status == DeliverableStatus.published,
        )
        .order_by(desc(Deliverable.likes_count + Deliverable.comments_count))
        .limit(10)
    )
    top_posts = [
        PublicReportPostOut(
            id=d.id,
            title=d.title,
            platform=d.platform,
            deliverable_type=d.deliverable_type,
            published_at=d.published_at,
            live_post_url=d.live_post_url,
            likes_count=d.likes_count or 0,
            comments_count=d.comments_count or 0,
            shares_count=d.shares_count or 0,
            reach_count=d.reach_count or 0,
        )
        for d in posts_res.scalars().all()
    ]

    return PublicClientReportOut(
        token=rt.token,
        client_name=client.business_name,
        agency_name=agency.name,
        agency_logo_url=agency.logo_url,
        agency_brand_color=agency.brand_color,
        month=rt.month,
        year=rt.year,
        views_count=rt.views_count,
        execution=overview.execution,
        sentiment=overview.sentiment,
        top_posts=top_posts,
    )
