from __future__ import annotations

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal
from app.models.campaign_discussion import CampaignDiscussionMessage

logger = logging.getLogger(__name__)


async def get_campaign_discussion_context(
    campaign_id: uuid.UUID | str | None,
    db: AsyncSession | None = None,
    limit: int = 30,
) -> str:
    """
    Fetch recent team discussion messages for a campaign and format them as
    a concise context block for Campaign Strategist & Content Architect agents.
    """
    if not campaign_id:
        return ""
    if isinstance(campaign_id, str):
        try:
            campaign_id = uuid.UUID(campaign_id)
        except ValueError:
            return ""

    async def _query(session: AsyncSession) -> list[CampaignDiscussionMessage]:
        stmt = (
            select(CampaignDiscussionMessage)
            .where(CampaignDiscussionMessage.campaign_id == campaign_id)
            .order_by(CampaignDiscussionMessage.created_at.desc())
            .limit(limit)
        )
        res = await session.execute(stmt)
        rows = list(res.scalars().all())
        rows.reverse()
        return rows

    try:
        if db is not None:
            messages = await _query(db)
        else:
            async with AsyncSessionLocal() as session:
                messages = await _query(session)
    except Exception as exc:
        logger.warning("Failed to load campaign discussion context for %s: %s", campaign_id, exc)
        return ""

    if not messages:
        return ""

    lines = [
        f"- [{m.author_name} ({m.author_role})]: {m.content.strip()}"
        for m in messages
        if m.content and m.content.strip()
    ]
    if not lines:
        return ""
    return "\n".join(lines)
