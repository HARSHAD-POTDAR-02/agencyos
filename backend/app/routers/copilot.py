from __future__ import annotations

import json
import logging
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete as sql_delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.dependencies import require_agency_member
from app.core.llm import invoke_structured_llm
from app.models.agency import Agency
from app.models.user import Membership, RoleEnum, User
from app.models.brand_profile import BrandProfile
from app.models.campaign import Campaign, CampaignStatus
from app.models.client import Client, ClientStatus
from app.models.client_reviewer import ClientReviewer
from app.models.comment import DeliverableComment
from app.models.contract import Contract, ContractStatus, ScopeItem
from app.models.copilot_memory import CopilotThread, CopilotThreadMessage
from app.models.deliverable import Deliverable, DeliverableStatus
from app.models.client_social_account import ClientSocialAccount
from app.models.social_comment import EngagementStatus, SocialComment
from app.models.task import Task, TaskPriority, TaskStatus

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/agencies/{agency_id}/copilot", tags=["copilot"])

MANAGER_ROLES = {"owner", "manager", "account_manager"}
ALLOWED_ACTION_TYPES = {
    # Clients & Brand Setup
    "create_client",
    "update_client",
    "delete_client",
    "update_brand_profile",
    "lock_brand_guidelines",
    "create_contract",
    "edit_contract",
    "delete_contract",
    "invite_client_reviewer",
    # Team & Permissions
    "add_team_member",
    "change_member_role",
    "remove_team_member",
    # Campaigns & Strategy
    "create_campaign_sprint",
    "edit_campaign",
    "push_campaign_to_production",
    "delete_campaign",
    # Tasks & Production
    "create_task",
    "edit_task",
    "assign_task",
    "bulk_assign_tasks",
    "reschedule_task",
    "update_task_status",
    "approve_task_step",
    "request_task_revision",
    "undo_task_approval",
    "delete_task",
    "generate_task_metadata",
    # Approvals, Calendar & Comments
    "schedule_deliverable",
    "update_deliverable_status",
    "create_deliverable",
    "send_review_email",
    "add_deliverable_comment",
    # Community Inbox
    "mark_comment_status",
    # Agency Settings
    "update_agency_settings",
}
MANAGER_ONLY_ACTIONS = {
    "create_client",
    "update_client",
    "delete_client",
    "update_brand_profile",
    "lock_brand_guidelines",
    "create_contract",
    "edit_contract",
    "delete_contract",
    "invite_client_reviewer",
    "add_team_member",
    "change_member_role",
    "remove_team_member",
    "create_campaign_sprint",
    "edit_campaign",
    "push_campaign_to_production",
    "delete_campaign",
    "create_task",
    "assign_task",
    "bulk_assign_tasks",
    "approve_task_step",
    "request_task_revision",
    "undo_task_approval",
    "delete_task",
    "schedule_deliverable",
    "update_deliverable_status",
    "create_deliverable",
    "send_review_email",
    "add_deliverable_comment",
    "mark_comment_status",
    "update_agency_settings",
}
HIGH_RISK_ACTIONS = {"delete_task", "delete_campaign", "delete_contract", "delete_client", "remove_team_member"}


def _describe_current_page(path: str | None) -> str:
    """Return a concise, accurate UI guide for the page the user is currently viewing."""
    p = (path or "/dashboard").split("?")[0].rstrip("/") or "/dashboard"
    if p == "/dashboard":
        return "Dashboard (/dashboard): Overview of active clients, Production Pipeline tasks, and Deadlines Radar. Buttons: Sync (R), New Client (C), Plan with AI."
    if p == "/clients":
        return "Clients Directory (/clients): Filter clients by status (Active, Onboarding, Paused, Offboarded) or click 'Onboard Client' to add one."
    if p.startswith("/clients/"):
        return (
            "Client Workspace Detail (/clients/{id}): Tabs left-to-right are "
            "1) Brand Voice & Parameters (click 'Lock & Confirm Guidelines'), "
            "2) Contracts & Limits (click 'Create Contract' or 'Edit' — checkboxes for platforms/deliverables, 30/60/90-day presets), "
            "3) Campaign Sprints (click 'Open Campaign Plan'), "
            "4) Reviewers (click 'Invite Reviewer' for client portal login), "
            "5) Social & Publishing (click 'Connect via Meta' which opens a new tab, or Manual Configuration), "
            "6) Performance Audit (monthly delivery report). Bottom 'Next Step' button guides forward to Campaign Studio."
        )
    if p == "/campaigns":
        return "Campaign Studio (/campaigns): AI strategy & sprint generator chat. Pick client & sprint draft at top, chat to refine brief/platforms/formats, click 'Pitch Deck' to present, or 'Plans →' to open Campaign Plans."
    if p == "/campaign-plans":
        return "Campaign Plans (/campaign-plans): Switch between '30-Day Calendar' and 'Detailed List'. Click 'Deep Dive & Edit with AI' on a deliverable card, 'Pitch Deck' to present/PDF, or 'Push to Production' to create Kanban tasks."
    if p == "/tasks":
        return "Tasks Kanban (/tasks): Drag/update status, assign specialists, click 'Upload / Drive' to upload media or import from Google Drive, or click 'Workbench' to open full task detail."
    if p.startswith("/tasks/"):
        return (
            "Task Detail Workbench (/tasks/{id}): Top card is 'Submit Deliverable Work' (upload files, Google Drive import, 'AI Titles & Hashtags'). "
            "Timeline updates dynamically by task type. Scriptwriters see 'Viral Teleprompter & Script Studio' (others can click 'Show Full Workbench'). "
            "During Internal Review, Managers see 'Approve Step & Unlock Next' and 'Request Revision'. Approved tasks show 'Undo Approval / Move Back'."
        )
    if p == "/approvals":
        return "Approvals Queue (/approvals): Final client-facing deliverable lifecycle (Awaiting Client Review, Changes Requested, Ready to Publish, Scheduled, Published). Click 'Publish' on approved items or share magic review link."
    if p == "/calendar":
        return "Content Calendar (/calendar): Month/Week view of scheduled & published posts. Filter by client/platform, or click 'Generate Sprint' to start a campaign."
    if p == "/engagement":
        return "Community Inbox (/engagement): Sync live Meta comments/DMs, click an AI Suggested Reply to jump straight to the reply box, and send replies."
    if p == "/reports":
        return "Analytics & Reports (/reports): Select a client, click 'Sync Meta' to refresh insights, 'Share Report' for client link, or 'Export Executive PDF (⌘P)'."
    if p == "/cortex":
        return "Brand Memory (/cortex): Review learned brand facts, inspect Living Brand Vault rules, ingest knowledge documents, or query the Agency Brain."
    if p == "/team":
        return "Team (/team): Click 'Add Specialist (C)' to invite/register writers, editors, videographers, or designers for auto-routing."
    if p == "/billing":
        return "Billing & Credits (/billing): View AI credit balance and select a credit top-up pack."
    if p == "/settings":
        return "Settings (/settings): Agency defaults, currency (INR), AI creative preset, and click 'Save Settings'."
    return f"Agency Page ({p}): Use the left sidebar or ⌘K search to navigate between Clients, Campaign Studio, Plans, Tasks, Approvals, Calendar, and Reports."


def _is_manager(membership: Membership) -> bool:
    role_val = membership.role.value if hasattr(membership.role, "value") else str(membership.role)
    return role_val.lower() in MANAGER_ROLES


def _build_date_reference(today: date) -> dict[str, str]:
    """Provide exact weekday and upcoming ISO dates so the LLM never miscalculates relative dates."""
    weekday_names = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    ref: dict[str, str] = {
        "today": today.isoformat(),
        "today_weekday": weekday_names[today.weekday()].capitalize(),
        "tomorrow": (today + timedelta(days=1)).isoformat(),
    }
    for idx, name in enumerate(weekday_names):
        delta = (idx - today.weekday()) % 7
        if delta == 0:
            delta = 7
        ref[f"next_{name}"] = (today + timedelta(days=delta)).isoformat()
    return ref


def _sanitize_copilot_reply(reply: str, has_pending_actions: bool) -> str:
    """Clean raw inline route leaks and prevent premature past-tense mutation claims."""
    text = (reply or "").strip()
    if not text:
        return text
    # Strip trailing raw "Link: /tasks" style artifacts (rendered as chips separately)
    text = re.sub(r"\s*Link:\s*/[a-zA-Z0-9_/\-{}]+", "", text).strip()

    # Deterministic bullet formatter: if the LLM squashed a list into one dense paragraph
    # like "4 tasks due 2026-12-18: Task A, Task B, Task C. Plus 13 older tasks...",
    # split it cleanly into a bold heading + Markdown bullet list.
    if "\n- " not in text and "\n* " not in text and not re.search(r"(^|\n)\d+\.\s", text):
        m = re.match(r"^([^:\n]{4,90}):\s+(.+)$", text, flags=re.DOTALL)
        if m:
            heading, body = m.group(1).strip(), m.group(2).strip()
            # Separate trailing "Plus ..." or "Also ..." summary sentence if present
            trailing = ""
            parts = re.split(r"\.\s+(?=(?:Plus|Also|Note:|Next:|Additional)\b)", body, maxsplit=1)
            if len(parts) == 2:
                body, trailing = parts[0].strip(), parts[1].strip()
            body = body.rstrip(".")
            # Split items on commas outside parentheses
            items = [it.strip() for it in re.split(r",\s*(?![^()]*\))", body) if it.strip()]
            if len(items) >= 2:
                bullets = "\n".join(f"- {it}" for it in items)
                text = f"**{heading}**\n\n{bullets}"
                if trailing:
                    text = f"{text}\n\n{trailing}"

    if has_pending_actions:
        past_tense = re.search(
            r"^(Created|Rescheduled|Deleted|Assigned|Updated|Moved|Generated|Undid|Approved|Removed|Onboarded|Submitted)\b"
            r"|\b(has been (updated|deleted|removed|onboarded|created|approved|rescheduled))\b",
            text,
            flags=re.IGNORECASE,
        )
        if past_tense:
            text = (
                "Ready for your review — check the form below and click **Submit & Confirm** (or **Confirm Delete** for removals):\n\n"
                f"- {text}"
            )
    else:
        false_done = re.search(
            r"\b(has been (updated|deleted|removed|onboarded|created|approved|rescheduled)|"
            r"role has been updated|campaign .* has been deleted|task rescheduled to|undid the approval|"
            r"approved the task step)\b",
            text,
            flags=re.IGNORECASE,
        )
        if false_done:
            text = (
                f"{text}\n\n"
                "> **Heads up:** No change was actually executed yet because no confirmation card was generated. "
                "Please ask again naming the exact item (e.g. task, client, or member) and I'll pop up a confirmation card."
            )
    return text


class CopilotMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class CopilotLink(BaseModel):
    label: str
    href: str


class CopilotFormField(BaseModel):
    name: str
    label: str
    type: Literal["text", "email", "number", "date", "select", "textarea"] = "text"
    required: bool = False
    placeholder: str | None = None
    options: list[str] = Field(default_factory=list)
    value: str | int | None = None


class CopilotPendingAction(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    tier: Literal["tier1", "tier2"] = "tier1"
    title: str
    summary: str
    action_type: Literal[
        "create_client",
        "update_client",
        "delete_client",
        "update_brand_profile",
        "lock_brand_guidelines",
        "create_contract",
        "edit_contract",
        "delete_contract",
        "invite_client_reviewer",
        "add_team_member",
        "change_member_role",
        "remove_team_member",
        "create_campaign_sprint",
        "edit_campaign",
        "push_campaign_to_production",
        "delete_campaign",
        "create_task",
        "edit_task",
        "assign_task",
        "bulk_assign_tasks",
        "reschedule_task",
        "update_task_status",
        "approve_task_step",
        "request_task_revision",
        "undo_task_approval",
        "delete_task",
        "generate_task_metadata",
        "schedule_deliverable",
        "update_deliverable_status",
        "create_deliverable",
        "send_review_email",
        "add_deliverable_comment",
        "mark_comment_status",
        "update_agency_settings",
    ]
    payload: dict[str, Any] = Field(default_factory=dict)
    fields: list[CopilotFormField] = Field(default_factory=list)

    @field_validator("payload", mode="before")
    @classmethod
    def _coerce_json_payload(cls, v: Any) -> dict[str, Any]:
        if v is None:
            return {}
        if isinstance(v, dict):
            return v
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return {}
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                return {}
        return {}


class CopilotActiveSubject(BaseModel):
    entity_type: Literal["client", "task", "campaign", "deliverable"]
    entity_id: str
    label: str


class CopilotThreadMessageOut(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    content: str
    links: list[CopilotLink] = Field(default_factory=list)
    pending_actions: list[CopilotPendingAction] = Field(default_factory=list)
    created_at: str | None = None


class CopilotThreadResponse(BaseModel):
    thread_id: str | None = None
    active_subject: CopilotActiveSubject | None = None
    messages: list[CopilotThreadMessageOut] = Field(default_factory=list)


class CopilotChatRequest(BaseModel):
    messages: list[CopilotMessage] = Field(min_length=1)
    thread_id: uuid.UUID | None = None
    current_path: str | None = None
    client_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    campaign_id: uuid.UUID | None = None
    deliverable_id: uuid.UUID | None = None


class CopilotChatResponse(BaseModel):
    thread_id: str | None = None
    active_subject: CopilotActiveSubject | None = None
    reply: str
    links: list[CopilotLink] = Field(default_factory=list)
    pending_actions: list[CopilotPendingAction] = Field(default_factory=list)


class CopilotLLMPendingAction(BaseModel):
    """Lightweight LLM-facing action schema without `fields` (server attaches exact inline forms)."""
    tier: Literal["tier1", "tier2"] = "tier1"
    title: str
    summary: str
    action_type: Literal[
        "create_client",
        "update_client",
        "delete_client",
        "update_brand_profile",
        "lock_brand_guidelines",
        "create_contract",
        "edit_contract",
        "delete_contract",
        "invite_client_reviewer",
        "add_team_member",
        "change_member_role",
        "remove_team_member",
        "create_campaign_sprint",
        "edit_campaign",
        "push_campaign_to_production",
        "delete_campaign",
        "create_task",
        "edit_task",
        "assign_task",
        "bulk_assign_tasks",
        "reschedule_task",
        "update_task_status",
        "approve_task_step",
        "request_task_revision",
        "undo_task_approval",
        "delete_task",
        "generate_task_metadata",
        "schedule_deliverable",
        "update_deliverable_status",
        "create_deliverable",
        "send_review_email",
        "add_deliverable_comment",
        "mark_comment_status",
        "update_agency_settings",
    ]
    payload: dict[str, Any] = Field(default_factory=dict)

    @field_validator("payload", mode="before")
    @classmethod
    def _coerce_json_payload(cls, v: Any) -> dict[str, Any]:
        if v is None:
            return {}
        if isinstance(v, dict):
            return v
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return {}
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                return {}
        return {}


class CopilotLLMOutput(BaseModel):
    reply: str = Field(description="Concise, helpful, plain-English answer (max 6 short lines).")
    links: list[CopilotLink] = Field(default_factory=list, description="0-3 helpful internal navigation links.")
    pending_actions: list[CopilotLLMPendingAction] = Field(
        default_factory=list,
        description="Structured mutation cards awaiting explicit human confirmation. Never pretend they already ran.",
    )
    active_subject: CopilotActiveSubject | None = Field(
        default=None,
        description="The specific client, task, campaign, or deliverable this turn is focused on (for follow-up memory).",
    )

    @field_validator("active_subject", mode="before")
    @classmethod
    def _coerce_active_subject(cls, v: Any) -> Any:
        if v is None or not isinstance(v, dict):
            return None
        etype = str(v.get("entity_type") or "").strip().lower()
        eid = str(v.get("entity_id") or "").strip()
        if etype not in ("client", "task", "campaign", "deliverable") or not eid:
            return None
        return {
            "entity_type": etype,
            "entity_id": eid,
            "label": str(v.get("label") or eid)[:255],
        }


class CopilotExecuteRequest(BaseModel):
    action_type: str
    payload: dict[str, Any] = Field(default_factory=dict)

    @field_validator("payload", mode="before")
    @classmethod
    def _coerce_json_payload(cls, v: Any) -> dict[str, Any]:
        if v is None:
            return {}
        if isinstance(v, dict):
            return v
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return {}
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                return {}
        return {}


class CopilotExecuteResponse(BaseModel):
    success: bool
    message: str
    navigate_to: str | None = None
    result: dict[str, Any] | None = None


async def _build_workspace_snapshot(
    agency_id: uuid.UUID,
    membership: Membership,
    db: AsyncSession,
) -> dict[str, Any]:
    today = date.today()
    is_mgr = _is_manager(membership)
    role_val = membership.role.value if hasattr(membership.role, "value") else str(membership.role)

    # Clients + setup completeness
    clients_res = await db.execute(
        select(Client).where(Client.agency_id == agency_id).order_by(Client.created_at.desc()).limit(25)
    )
    clients = list(clients_res.scalars().all())
    client_ids = [c.id for c in clients]
    client_map = {str(c.id): c.business_name for c in clients}

    contracts_by_client: set[uuid.UUID] = set()
    contracts_list_by_client: dict[uuid.UUID, list[dict[str, Any]]] = {}
    social_by_client: set[uuid.UUID] = set()
    if client_ids:
        ct_res = await db.execute(
            select(Contract).where(Contract.client_id.in_(client_ids))
        )
        for ct in ct_res.scalars().all():
            contracts_by_client.add(ct.client_id)
            contracts_list_by_client.setdefault(ct.client_id, []).append(
                {
                    "id": str(ct.id),
                    "name": ct.name,
                    "status": ct.status.value if hasattr(ct.status, "value") else str(ct.status),
                    "end_date": ct.end_date.isoformat() if ct.end_date else None,
                    "monthly_fee_inr": float(ct.monthly_fee_inr) if ct.monthly_fee_inr is not None else None,
                }
            )
        soc_res = await db.execute(
            select(ClientSocialAccount.client_id).where(ClientSocialAccount.client_id.in_(client_ids))
        )
        social_by_client = set(soc_res.scalars().all())

    brand_confirmed_by_client: set[uuid.UUID] = set()
    if client_ids:
        bp_res = await db.execute(
            select(BrandProfile.client_id).where(
                BrandProfile.client_id.in_(client_ids),
                BrandProfile.is_confirmed.is_(True),
            )
        )
        brand_confirmed_by_client = set(bp_res.scalars().all())

    client_summaries = []
    for c in clients:
        missing = []
        if c.id not in brand_confirmed_by_client:
            missing.append("brand_guidelines")
        if c.id not in contracts_by_client:
            missing.append("contract")
        if c.id not in social_by_client:
            missing.append("meta_social")
        client_summaries.append(
            {
                "id": str(c.id),
                "name": c.business_name,
                "industry": c.industry or "Unspecified",
                "status": c.status.value if hasattr(c.status, "value") else str(c.status),
                "brand_guidelines_locked": c.id in brand_confirmed_by_client,
                "has_contract": c.id in contracts_by_client,
                "contracts": contracts_list_by_client.get(c.id, []),
                "has_meta_social": c.id in social_by_client,
                "missing_setup": missing,
            }
        )

    # Tasks (specialists only see their own assigned tasks)
    task_query = select(Task).where(Task.agency_id == agency_id).order_by(Task.created_at.desc()).limit(80)
    if not is_mgr:
        task_query = task_query.where(Task.assignee_id == membership.user_id)
    tasks_res = await db.execute(task_query)
    tasks = list(tasks_res.scalars().all())

    overdue_tasks = []
    unassigned_tasks = []
    in_review_tasks = []
    active_tasks = []
    for t in tasks:
        st = t.status.value if hasattr(t.status, "value") else str(t.status)
        item = {
            "id": str(t.id),
            "title": t.title,
            "status": st,
            "client": client_map.get(str(t.client_id), "Unknown") if t.client_id else "General",
            "due_date": t.due_date.isoformat() if t.due_date else None,
            "assignee_id": str(t.assignee_id) if t.assignee_id else None,
            "task_type": t.task_type or "general",
        }
        if st not in ("approved", "done") and t.due_date and t.due_date < today:
            overdue_tasks.append(item)
        if st not in ("approved", "done") and not t.assignee_id:
            unassigned_tasks.append(item)
        if st == "internal_review":
            in_review_tasks.append(item)
        if st not in ("done",):
            active_tasks.append(item)

    # Campaigns, Deliverables, Performance Summary & Inbox (manager only)
    campaigns_summary: list[dict[str, Any]] = []
    pending_approvals: list[dict[str, Any]] = []
    ready_to_publish: list[dict[str, Any]] = []
    performance_summary: dict[str, Any] = {}
    inbox_pending: list[dict[str, Any]] = []

    if is_mgr and client_ids:
        camp_res = await db.execute(
            select(Campaign)
            .where(Campaign.client_id.in_(client_ids))
            .order_by(Campaign.updated_at.desc())
            .limit(20)
        )
        for camp in camp_res.scalars().all():
            campaigns_summary.append(
                {
                    "id": str(camp.id),
                    "name": camp.name,
                    "status": camp.status.value if hasattr(camp.status, "value") else str(camp.status),
                    "client": client_map.get(str(camp.client_id), "Unknown"),
                    "period": f"{camp.period_month}/{camp.period_year}" if camp.period_month and camp.period_year else None,
                }
            )

        deliv_res = await db.execute(
            select(Deliverable, Campaign.client_id)
            .join(Campaign, Deliverable.campaign_id == Campaign.id)
            .where(
                Campaign.client_id.in_(client_ids),
                Deliverable.status.in_(
                    [
                        DeliverableStatus.client_review,
                        DeliverableStatus.changes_requested,
                        DeliverableStatus.approved,
                        DeliverableStatus.scheduled,
                    ]
                ),
            )
            .limit(40)
        )
        for d, cid in deliv_res.all():
            dst = d.status.value if hasattr(d.status, "value") else str(d.status)
            entry = {
                "id": str(d.id),
                "title": d.title,
                "status": dst,
                "client": client_map.get(str(cid), "Unknown"),
                "platform": d.platform,
                "planned_date": d.planned_date.isoformat() if d.planned_date else None,
                "scheduled_at": d.scheduled_at.isoformat() if d.scheduled_at else None,
            }
            if dst in ("client_review", "changes_requested"):
                pending_approvals.append(entry)
            else:
                ready_to_publish.append(entry)

        # Real aggregated metrics from published Deliverables
        pub_res = await db.execute(
            select(Deliverable, Campaign.client_id)
            .join(Campaign, Deliverable.campaign_id == Campaign.id)
            .where(
                Campaign.client_id.in_(client_ids),
                Deliverable.status == DeliverableStatus.published,
            )
            .order_by(Deliverable.published_at.desc().nullslast())
            .limit(30)
        )
        pub_rows = pub_res.all()
        if pub_rows:
            total_views = sum(int(d.views_count or 0) for d, _ in pub_rows)
            total_likes = sum(int(d.likes_count or 0) for d, _ in pub_rows)
            total_comments = sum(int(d.comments_count or 0) for d, _ in pub_rows)
            total_shares = sum(int(d.shares_count or 0) for d, _ in pub_rows)
            performance_summary = {
                "published_posts_counted": len(pub_rows),
                "total_views": total_views,
                "total_likes": total_likes,
                "total_comments": total_comments,
                "total_shares": total_shares,
                "recent_published": [
                    {
                        "title": d.title,
                        "client": client_map.get(str(cid), "Unknown"),
                        "platform": d.platform,
                        "views": int(d.views_count or 0),
                        "likes": int(d.likes_count or 0),
                    }
                    for d, cid in pub_rows[:5]
                ],
            }

        # Pending Community Inbox comments
        cmt_res = await db.execute(
            select(SocialComment)
            .where(
                SocialComment.agency_id == agency_id,
                SocialComment.status == EngagementStatus.pending,
            )
            .order_by(SocialComment.commented_at.desc())
            .limit(10)
        )
        for cm in cmt_res.scalars().all():
            inbox_pending.append(
                {
                    "id": str(cm.id),
                    "client": client_map.get(str(cm.client_id), "Unknown"),
                    "platform": cm.platform,
                    "author": cm.author_username,
                    "text": (cm.comment_text or "")[:140],
                    "sentiment": cm.sentiment.value if hasattr(cm.sentiment, "value") else str(cm.sentiment),
                    "urgency": cm.urgency,
                    "ai_suggested_reply": (cm.ai_suggested_reply or "")[:160] or None,
                }
            )

    # Team members (for task assignment)
    team: list[dict[str, str]] = []
    if is_mgr:
        mem_res = await db.execute(
            select(Membership, User)
            .join(User, Membership.user_id == User.id)
            .where(Membership.agency_id == agency_id)
            .limit(30)
        )
        for m, u in mem_res.all():
            mr = m.role.value if hasattr(m.role, "value") else str(m.role)
            team.append({"user_id": str(u.id), "name": u.full_name or u.email, "role": mr})

    return {
        "today": today.isoformat(),
        "date_reference": _build_date_reference(today),
        "caller_role": role_val,
        "is_manager_or_owner": is_mgr,
        "clients": client_summaries,
        "overdue_tasks": overdue_tasks[:20],
        "unassigned_tasks": unassigned_tasks[:20],
        "in_review_tasks": in_review_tasks[:20],
        "active_tasks": active_tasks[:30],
        "campaigns": campaigns_summary,
        "pending_approvals": pending_approvals[:20],
        "ready_to_publish": ready_to_publish[:20],
        "performance_summary": performance_summary,
        "inbox_pending": inbox_pending,
        "team_members": team,
    }


async def _get_or_create_active_thread(
    agency_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
    requested_thread_id: uuid.UUID | None = None,
) -> CopilotThread:
    thread: CopilotThread | None = None
    if requested_thread_id is not None:
        candidate = await db.get(CopilotThread, requested_thread_id)
        if candidate and candidate.agency_id == agency_id and candidate.user_id == user_id and candidate.is_active:
            thread = candidate
    if thread is None:
        res = await db.execute(
            select(CopilotThread)
            .where(
                CopilotThread.agency_id == agency_id,
                CopilotThread.user_id == user_id,
                CopilotThread.is_active.is_(True),
            )
            .order_by(CopilotThread.updated_at.desc())
            .limit(1)
        )
        thread = res.scalars().first()
    if thread is None:
        thread = CopilotThread(agency_id=agency_id, user_id=user_id, is_active=True)
        db.add(thread)
        await db.flush()
    return thread


def _subject_from_thread(thread: CopilotThread | None) -> CopilotActiveSubject | None:
    if not thread or not thread.active_entity_type or not thread.active_entity_id:
        return None
    if thread.active_entity_type not in ("client", "task", "campaign", "deliverable"):
        return None
    return CopilotActiveSubject(
        entity_type=thread.active_entity_type,  # type: ignore[arg-type]
        entity_id=thread.active_entity_id,
        label=thread.active_entity_label or thread.active_entity_id,
    )


async def _load_focused_entity(
    agency_id: uuid.UUID,
    membership: Membership,
    db: AsyncSession,
    payload: CopilotChatRequest,
    thread: CopilotThread | None,
) -> tuple[dict[str, Any] | None, CopilotActiveSubject | None]:
    """Load exact DB details for the item currently open on screen or remembered from the previous turn."""
    is_mgr = _is_manager(membership)
    # 1. Explicit page-level task_id
    if payload.task_id:
        task = await db.get(Task, payload.task_id)
        if task and task.agency_id == agency_id and (is_mgr or task.assignee_id == membership.user_id):
            return (
                {
                    "entity_type": "task",
                    "id": str(task.id),
                    "title": task.title,
                    "status": task.status.value if hasattr(task.status, "value") else str(task.status),
                    "priority": task.priority.value if hasattr(task.priority, "value") else str(task.priority),
                    "task_type": task.task_type or "general",
                    "due_date": task.due_date.isoformat() if task.due_date else None,
                    "assignee_id": str(task.assignee_id) if task.assignee_id else None,
                    "client_id": str(task.client_id) if task.client_id else None,
                    "notes": (task.notes or "")[:500] or None,
                },
                CopilotActiveSubject(entity_type="task", entity_id=str(task.id), label=task.title),
            )
    # 2. Explicit page-level deliverable_id
    if payload.deliverable_id and is_mgr:
        d = await db.get(Deliverable, payload.deliverable_id)
        if d:
            camp = await db.get(Campaign, d.campaign_id)
            if camp:
                cl = await db.get(Client, camp.client_id)
                if cl and cl.agency_id == agency_id:
                    return (
                        {
                            "entity_type": "deliverable",
                            "id": str(d.id),
                            "title": d.title,
                            "status": d.status.value if hasattr(d.status, "value") else str(d.status),
                            "platform": d.platform,
                            "campaign_id": str(camp.id),
                            "client_id": str(cl.id),
                            "client_name": cl.business_name,
                        },
                        CopilotActiveSubject(entity_type="deliverable", entity_id=str(d.id), label=d.title),
                    )
    # 3. Explicit page-level campaign_id
    if payload.campaign_id and is_mgr:
        camp = await db.get(Campaign, payload.campaign_id)
        if camp:
            cl = await db.get(Client, camp.client_id)
            if cl and cl.agency_id == agency_id:
                return (
                    {
                        "entity_type": "campaign",
                        "id": str(camp.id),
                        "title": camp.name,
                        "status": camp.status.value if hasattr(camp.status, "value") else str(camp.status),
                        "client_id": str(cl.id),
                        "client_name": cl.business_name,
                    },
                    CopilotActiveSubject(entity_type="campaign", entity_id=str(camp.id), label=camp.name),
                )
    # 4. Explicit page-level client_id
    if payload.client_id:
        cl = await db.get(Client, payload.client_id)
        if cl and cl.agency_id == agency_id:
            ct_res = await db.execute(select(Contract).where(Contract.client_id == cl.id).limit(1))
            has_contract = ct_res.scalars().first() is not None
            soc_res = await db.execute(
                select(ClientSocialAccount).where(ClientSocialAccount.client_id == cl.id).limit(1)
            )
            has_social = soc_res.scalars().first() is not None
            return (
                {
                    "entity_type": "client",
                    "id": str(cl.id),
                    "name": cl.business_name,
                    "industry": cl.industry or "Unspecified",
                    "status": cl.status.value if hasattr(cl.status, "value") else str(cl.status),
                    "has_contract": has_contract,
                    "has_meta_social": has_social,
                },
                CopilotActiveSubject(entity_type="client", entity_id=str(cl.id), label=cl.business_name),
            )
    # 5. Fall back to the thread's remembered active subject across turns
    remembered = _subject_from_thread(thread)
    if remembered:
        return (
            {
                "entity_type": remembered.entity_type,
                "id": remembered.entity_id,
                "label": remembered.label,
                "source": "remembered_from_previous_turn",
            },
            remembered,
        )
    return None, None


@router.get("/thread", response_model=CopilotThreadResponse)
async def get_copilot_thread(
    agency_id: uuid.UUID,
    membership: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> CopilotThreadResponse:
    """Return the caller's active persistent Copilot thread and recent messages."""
    res = await db.execute(
        select(CopilotThread)
        .where(
            CopilotThread.agency_id == agency_id,
            CopilotThread.user_id == membership.user_id,
            CopilotThread.is_active.is_(True),
        )
        .order_by(CopilotThread.updated_at.desc())
        .limit(1)
    )
    thread = res.scalars().first()
    if not thread:
        return CopilotThreadResponse()

    msg_res = await db.execute(
        select(CopilotThreadMessage)
        .where(CopilotThreadMessage.thread_id == thread.id)
        .order_by(CopilotThreadMessage.created_at.desc(), CopilotThreadMessage.role.asc())
        .limit(40)
    )
    msgs = list(reversed(msg_res.scalars().all()))
    return CopilotThreadResponse(
        thread_id=str(thread.id),
        active_subject=_subject_from_thread(thread),
        messages=[
            CopilotThreadMessageOut(
                id=str(m.id),
                role="user" if m.role == "user" else "assistant",
                content=m.content,
                links=[CopilotLink(**lnk) for lnk in (m.links_json or []) if isinstance(lnk, dict)],
                pending_actions=[
                    CopilotPendingAction(**act)
                    for act in (m.pending_actions_json or [])
                    if isinstance(act, dict)
                ],
                created_at=m.created_at.isoformat() if m.created_at else None,
            )
            for m in msgs
        ],
    )


@router.delete("/thread")
async def reset_copilot_thread(
    agency_id: uuid.UUID,
    membership: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    """Archive the caller's active Copilot thread so the next message starts fresh."""
    res = await db.execute(
        select(CopilotThread).where(
            CopilotThread.agency_id == agency_id,
            CopilotThread.user_id == membership.user_id,
            CopilotThread.is_active.is_(True),
        )
    )
    for t in res.scalars().all():
        t.is_active = False
    await db.commit()
    return {"reset": True}


def _enrich_action_fields(act: CopilotPendingAction) -> CopilotPendingAction:
    """Guarantee crisp editable inline form fields for form-backed actions and clear warnings."""
    p = act.payload or {}

    def _f(
        name: str,
        label: str,
        ftype: Literal["text", "email", "number", "date", "select", "textarea"] = "text",
        required: bool = False,
        placeholder: str | None = None,
        options: list[str] | None = None,
    ) -> CopilotFormField:
        raw_val = p.get(name)
        val: str | int | None = None
        if raw_val is not None and not isinstance(raw_val, (dict, list)):
            val = raw_val if isinstance(raw_val, int) else str(raw_val)
        return CopilotFormField(
            name=name,
            label=label,
            type=ftype,
            required=required,
            placeholder=placeholder,
            options=options or [],
            value=val,
        )

    if act.action_type == "push_campaign_to_production":
        warning = "Note: Copilot pushes ALL deliverables in this campaign to production at once — it cannot push only 1–2 items and leave others in the planner."
        if warning not in act.summary:
            act.summary = f"{act.summary.strip()} {warning}".strip()

    if act.fields:
        return act

    role_opts = ["manager", "account_manager", "strategist", "writer", "designer", "editor", "owner"]
    client_status_opts = ["onboarding", "active", "paused", "offboarded"]
    priority_opts = ["low", "medium", "high", "urgent"]

    templates: dict[str, list[CopilotFormField]] = {
        "create_client": [
            _f("business_name", "Business Name", "text", True, "e.g. Acme Studio"),
            _f("industry", "Industry", "text", False, "e.g. Hospitality, D2C, SaaS"),
            _f("website", "Website", "text", False, "https://..."),
        ],
        "update_client": [
            _f("business_name", "Business Name", "text", False),
            _f("industry", "Industry", "text", False),
            _f("website", "Website", "text", False),
            _f("status", "Status", "select", False, options=client_status_opts),
        ],
        "update_brand_profile": [
            _f("brand_voice", "Brand Voice & Tone", "textarea", False, "Describe tone, style, and voice..."),
        ],
        "create_contract": [
            _f("name", "Contract Name", "text", True, "e.g. Monthly Retainer"),
            _f("start_date", "Start Date", "date", False),
            _f("duration_days", "Duration (Days)", "number", False, "30 / 60 / 90"),
            _f("monthly_fee_inr", "Monthly Fee (INR)", "number", False, "e.g. 35000"),
            _f("revision_allowance", "Revisions Included", "number", False, "2"),
        ],
        "edit_contract": [
            _f("name", "Contract Name", "text", False),
            _f("start_date", "Start Date", "date", False),
            _f("end_date", "End Date", "date", False),
            _f("monthly_fee_inr", "Monthly Fee (INR)", "number", False),
            _f("status", "Status", "select", False, options=["draft", "active", "paused", "ended"]),
            _f("revision_allowance", "Revisions Included", "number", False),
            _f("notes", "Notes", "textarea", False),
        ],
        "invite_client_reviewer": [
            _f("email", "Reviewer Email", "email", True, "client@company.com"),
            _f("full_name", "Full Name", "text", False, "e.g. Priya Shah"),
        ],
        "add_team_member": [
            _f("email", "Work Email", "email", True, "member@youragency.com"),
            _f("full_name", "Full Name", "text", True, "e.g. Rohan Mehta"),
            _f("role", "Role", "select", True, options=role_opts),
        ],
        "change_member_role": [
            _f("role", "New Role", "select", True, options=role_opts),
        ],
        "edit_campaign": [
            _f("name", "Campaign Name", "text", False),
            _f("objective", "Objective", "textarea", False),
            _f("status", "Status", "select", False, options=["draft", "planning", "approved", "in_production", "completed"]),
        ],
        "edit_task": [
            _f("title", "Task Title", "text", False),
            _f("priority", "Priority", "select", False, options=priority_opts),
            _f("task_type", "Task Type", "text", False, "e.g. reel, carousel, script, edit"),
            _f("due_date", "Due Date", "date", False),
            _f("notes", "Notes", "textarea", False),
        ],
        "create_deliverable": [
            _f("title", "Deliverable Title", "text", True, "e.g. Weekend Drop Story"),
            _f("deliverable_type", "Type", "select", True, options=["story", "reel", "carousel", "static_post", "graphic"]),
            _f("platform", "Platform", "select", True, options=["instagram", "facebook", "linkedin"]),
            _f("status", "Initial Stage", "select", False, options=["client_review", "approved", "in_production", "not_started"]),
            _f("planned_date", "Planned Date", "date", False),
        ],
        "send_review_email": [
            _f("recipient_email", "Recipient Email", "email", True, "client@company.com"),
            _f("custom_note", "Optional Note for Client", "textarea", False, "Add any quick context for the reviewer..."),
        ],
        "add_deliverable_comment": [
            _f("message", "Comment", "textarea", True, "Write your internal comment or reply..."),
        ],
        "update_agency_settings": [
            _f("name", "Agency Name", "text", False),
            _f("timezone", "Timezone", "text", False, "Asia/Kolkata"),
            _f("brand_color", "Brand Accent Hex", "text", False, "#111114"),
        ],
    }

    if act.action_type in templates:
        act.fields = templates[act.action_type]
    return act


@router.post("/chat", response_model=CopilotChatResponse)
async def copilot_chat(
    agency_id: uuid.UUID,
    payload: CopilotChatRequest,
    membership: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> CopilotChatResponse:
    """Read workspace snapshot + persistent memory + focused entity and propose safe confirmation cards."""
    snapshot = await _build_workspace_snapshot(agency_id, membership, db)
    is_mgr = bool(snapshot["is_manager_or_owner"])

    thread = await _get_or_create_active_thread(
        agency_id=agency_id,
        user_id=membership.user_id,
        db=db,
        requested_thread_id=payload.thread_id,
    )
    focused_entity, active_subject = await _load_focused_entity(
        agency_id=agency_id,
        membership=membership,
        db=db,
        payload=payload,
        thread=thread,
    )

    # Load prior persisted messages for real cross-refresh memory
    hist_res = await db.execute(
        select(CopilotThreadMessage)
        .where(CopilotThreadMessage.thread_id == thread.id)
        .order_by(CopilotThreadMessage.created_at.desc())
        .limit(8)
    )
    persisted_history = list(reversed(hist_res.scalars().all()))

    allowed_actions_doc = (
        "CLIENTS & BRAND:\n"
        "- create_client (ONLY for client businesses, NEVER team members!): {business_name, industry?, website?}\n"
        "- update_client: {client_id, business_name?, industry?, website?, status?}\n"
        "- delete_client (tier2 high-risk): {client_id}\n"
        "- update_brand_profile: {client_id, brand_voice}\n"
        "- lock_brand_guidelines: {client_id}\n"
        "- create_contract: {client_id, name, start_date?, duration_days?, monthly_fee_inr?, revision_allowance?, items?: [{deliverable_type, platform, monthly_quantity}]}\n"
        "- edit_contract: {contract_id, name?, start_date?, end_date?, monthly_fee_inr?, status?, revision_allowance?, notes?, items?}\n"
        "- delete_contract (tier2 high-risk): {contract_id}\n"
        "- invite_client_reviewer: {client_id, email, full_name?}\n"
        "TEAM & PERMISSIONS:\n"
        "- add_team_member (USE THIS to onboard employees/specialists, NEVER create_client!): {email, full_name, role (manager|account_manager|strategist|writer|designer|editor|owner)}\n"
        "- change_member_role: {user_id, role}\n"
        "- remove_team_member (tier2 high-risk): {user_id}\n"
        "CAMPAIGNS:\n"
        "- create_campaign_sprint: {client_id, name, objective?, period_month?, period_year?}\n"
        "- edit_campaign: {campaign_id, name?, objective?, status?}\n"
        "- push_campaign_to_production (pushes ALL deliverables in the campaign — warn user!): {campaign_id}\n"
        "- delete_campaign (tier2 high-risk): {campaign_id}\n"
        "TASKS:\n"
        "- create_task: {title, client_id?, task_type?, due_date?, priority?, assignee_id?}\n"
        "- edit_task: {task_id, title?, priority?, task_type?, due_date?, notes?}\n"
        "- assign_task: {task_id, assignee_id}\n"
        "- bulk_assign_tasks: {task_ids: [uuid], assignee_id}\n"
        "- reschedule_task: {task_id, due_date}\n"
        "- update_task_status: {task_id, status}\n"
        "- approve_task_step: {task_id}\n"
        "- request_task_revision: {task_id, feedback?}\n"
        "- undo_task_approval: {task_id}\n"
        "- delete_task (tier2 high-risk): {task_id}\n"
        "- generate_task_metadata: {task_id}\n"
        "APPROVALS, COMMENTS & SETTINGS:\n"
        "- create_deliverable (use this to create a story/reel/carousel/post deliverable): {campaign_id, title, deliverable_type (story|reel|carousel|static_post|graphic), platform (instagram|facebook|linkedin), planned_date?}\n"
        "- schedule_deliverable: {deliverable_id, scheduled_at (ISO datetime)}\n"
        "- update_deliverable_status: {deliverable_id, status (client_review|approved|changes_requested|cancelled)}\n"
        "- send_review_email (direct email with magic review link + optional note): {deliverable_id, recipient_email?, custom_note?}\n"
        "- add_deliverable_comment (internal comment/reply): {deliverable_id, message}\n"
        "- mark_comment_status: {comment_id, status (resolved|ignored|hidden)}\n"
        "- update_agency_settings: {name?, timezone?, brand_color?}\n"
        if is_mgr
        else "- edit_task: {task_id, title?, notes?} (own tasks only)\n"
        "- reschedule_task: {task_id, due_date} (own tasks only)\n"
        "- update_task_status: {task_id, status (in_progress|internal_review)} (own tasks only)\n"
        "- generate_task_metadata: {task_id} (own tasks only)\n"
    )

    page_guide = _describe_current_page(payload.current_path)
    focus_context = (
        f"\nFOCUSED ENTITY (what 'this'/'it' refers to right now):\n{focused_entity}"
        if focused_entity
        else ""
    )
    date_ref = snapshot["date_reference"]
    latest_user_text = ""
    for msg in reversed(payload.messages):
        if msg.role == "user":
            latest_user_text = msg.content.strip()
            break

    system_prompt = (
        "You are Breiva Copilot, a concise, practical AI operations assistant for a marketing agency.\n"
        "RULES:\n"
        "1. Answer ONLY the LATEST user message directly using ONLY the live workspace snapshot JSON and focused entity below. "
        "Earlier messages are context only — NEVER repeat an answer to a previous question.\n"
        "2. MEMORY & PRONOUNS: If the user says 'this', 'it', 'that task', or 'that client', resolve it using FOCUSED ENTITY below "
        "or the most recently discussed entity in conversation history. Set `active_subject` to the entity you are working on.\n"
        "3. Never invent clients, tasks, counts, or analytics metrics (e.g., Instagram views, reach, engagement). "
        "If asked for unavailable metrics or publishing, state clearly that Copilot cannot read/run that yet and link to `/reports` or `/approvals`.\n"
        "4. DATES: Always copy exact YYYY-MM-DD dates from `date_reference` in the snapshot "
        f"(today={date_ref['today']} [{date_ref['today_weekday']}], tomorrow={date_ref['tomorrow']}, "
        f"next_monday={date_ref['next_monday']}, next_friday={date_ref['next_friday']}). Never guess weekday math.\n"
        "5. FORMAT CLEANLY using real Markdown:\n"
        "   - Use a brief bold heading (e.g. `**Pending Approvals (2)**`)\n"
        "   - Put each item on its own line starting with `- ` (never merge bullets into one paragraph)\n"
        "   - For step-by-step instructions, put each step on its own line (`1. ...`, `2. ...`)\n"
        "   - Add a blank line between sections\n"
        "   - Do NOT write raw `Link: /tasks` inside `reply`; put routes inside the `links` array instead.\n"
        "6. MUTATIONS, FORMS & PERMISSIONS:\n"
        "   - Emit a `pending_actions` card for ANY requested action so the human can review/edit form fields and click Confirm or Cancel.\n"
        "   - CRITICAL ENTITY RULE: NEVER use `create_client` for team members/employees/specialists — ALWAYS use `add_team_member` (one card per person!).\n"
        "   - For `push_campaign_to_production`, explicitly state WHICH campaign name is being pushed and warn that Copilot pushes ALL deliverables in that campaign at once (cannot push only 1–2 items).\n"
        "   - NEVER say the action already ran before Confirm. Write: 'Ready — review/fill the form below and click **Submit & Confirm**.'\n"
        "   - Owners and Managers are authorized for ALL listed actions. Mark destructive deletes/removals (`delete_task`, `delete_campaign`, `delete_contract`, `delete_client`, `remove_team_member`) as `tier: 'tier2'`.\n"
        "   - If the caller is a specialist (non-manager), politely refuse manager-only actions.\n"
        "7. NON-AUTOMATED FLOWS: For flows without a tool (Meta OAuth, editing a contract, uploading from Google Drive, exporting Pitch Deck PDF), "
        "give clear numbered steps tailored to the CURRENT PAGE GUIDE below and include the right link.\n"
        "8. Provide 0-3 accurate internal `links` (valid routes: /dashboard, /clients, /clients/{id}, /campaigns, /campaign-plans, /tasks, /tasks/{id}, /approvals, /calendar, /engagement, /reports, /team, /settings). "
        "Always link Community Inbox / comments questions to `/engagement` (NOT `/approvals`).\n"
        "9. Use exact UUIDs from the snapshot inside `payload`.\n\n"
        f"CURRENT PAGE GUIDE:\n{page_guide}{focus_context}\n\n"
        f"ALLOWED ACTIONS FOR CALLER ROLE ({snapshot['caller_role']}):\n{allowed_actions_doc}\n"
        f"LIVE WORKSPACE SNAPSHOT:\n{snapshot}\n\n"
        f"LATEST USER REQUEST (respond to THIS message):\n{latest_user_text}"
    )

    llm_messages: list[Any] = [SystemMessage(content=system_prompt)]
    if persisted_history:
        for hm in persisted_history[-6:]:
            if hm.role == "user":
                llm_messages.append(HumanMessage(content=hm.content))
            else:
                llm_messages.append(AIMessage(content=hm.content))
        if latest_user_text:
            llm_messages.append(HumanMessage(content=latest_user_text))
    else:
        for m in payload.messages[-6:]:
            if m.role == "user":
                llm_messages.append(HumanMessage(content=m.content))
            else:
                llm_messages.append(AIMessage(content=m.content))

    try:
        output = await invoke_structured_llm(
            prompt=llm_messages,
            schema_class=CopilotLLMOutput,
            temperature=0.1,
            model=settings.COPILOT_MODEL,
        )
    except Exception as exc:
        logger.warning(f"copilot_chat LLM error: {exc}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Breiva Copilot is temporarily unavailable. Please try again in a moment.",
        )

    # Filter out any action types disallowed for caller role and attach server-built form fields
    ZERO_UUID = "00000000-0000-0000-0000-000000000000"
    safe_actions: list[CopilotPendingAction] = []
    for raw_act in output.pending_actions or []:
        if raw_act.action_type not in ALLOWED_ACTION_TYPES:
            continue
        if not is_mgr and raw_act.action_type in MANAGER_ONLY_ACTIONS:
            continue
        p = dict(raw_act.payload or {})
        # Recover missing/placeholder UUIDs from active_subject or unique snapshot match
        if raw_act.action_type in ("update_client", "delete_client", "update_brand_profile", "lock_brand_guidelines", "create_contract", "invite_client_reviewer", "create_campaign_sprint"):
            if not p.get("client_id") or str(p.get("client_id")) == ZERO_UUID:
                if active_subject and active_subject.entity_type == "client":
                    p["client_id"] = active_subject.entity_id
                elif snapshot.get("clients"):
                    low = latest_user_text.lower()
                    for cl in snapshot["clients"]:
                        if cl["name"].lower() in low:
                            p["client_id"] = cl["id"]
                            break
        if raw_act.action_type in ("edit_campaign", "delete_campaign", "push_campaign_to_production"):
            if not p.get("campaign_id") or str(p.get("campaign_id")) == ZERO_UUID:
                if active_subject and active_subject.entity_type == "campaign":
                    p["campaign_id"] = active_subject.entity_id
                elif snapshot.get("campaigns"):
                    low = latest_user_text.lower()
                    for cp in snapshot["campaigns"]:
                        if cp["name"].lower() in low:
                            p["campaign_id"] = cp["id"]
                            break
        if raw_act.action_type in ("remove_team_member", "change_member_role"):
            if not p.get("user_id") or str(p.get("user_id")) == ZERO_UUID:
                if snapshot.get("team_members"):
                    low = latest_user_text.lower()
                    for tm in snapshot["team_members"]:
                        if tm["name"].lower() in low:
                            p["user_id"] = tm["user_id"]
                            break
        act = CopilotPendingAction(
            tier="tier2" if raw_act.action_type in HIGH_RISK_ACTIONS else "tier1",
            title=raw_act.title,
            summary=raw_act.summary,
            action_type=raw_act.action_type,
            payload=p,
            fields=[],
        )
        safe_actions.append(_enrich_action_fields(act))

    clean_reply = _sanitize_copilot_reply(output.reply, has_pending_actions=bool(safe_actions))
    clean_links = (output.links or [])[:3]
    final_actions = safe_actions[:4]

    # Resolve & persist active subject for next turn
    next_subject = output.active_subject or active_subject
    if not next_subject and final_actions:
        p0 = final_actions[0].payload or {}
        if p0.get("task_id"):
            next_subject = CopilotActiveSubject(
                entity_type="task",
                entity_id=str(p0["task_id"]),
                label=final_actions[0].title,
            )
        elif p0.get("client_id"):
            next_subject = CopilotActiveSubject(
                entity_type="client",
                entity_id=str(p0["client_id"]),
                label=final_actions[0].title,
            )

    if next_subject:
        thread.active_entity_type = next_subject.entity_type
        thread.active_entity_id = next_subject.entity_id
        thread.active_entity_label = next_subject.label[:255]
    if not thread.title and latest_user_text:
        thread.title = latest_user_text[:120]

    now_utc = datetime.now(timezone.utc)
    if latest_user_text:
        db.add(
            CopilotThreadMessage(
                thread_id=thread.id,
                role="user",
                content=latest_user_text,
                created_at=now_utc,
            )
        )
    db.add(
        CopilotThreadMessage(
            thread_id=thread.id,
            role="assistant",
            content=clean_reply,
            links_json=[lnk.model_dump() for lnk in clean_links],
            pending_actions_json=[act.model_dump() for act in final_actions],
            created_at=now_utc + timedelta(milliseconds=1),
        )
    )
    await db.commit()

    return CopilotChatResponse(
        thread_id=str(thread.id),
        active_subject=next_subject,
        reply=clean_reply,
        links=clean_links,
        pending_actions=final_actions,
    )


@router.post("/execute", response_model=CopilotExecuteResponse)
async def copilot_execute(
    agency_id: uuid.UUID,
    payload: CopilotExecuteRequest,
    membership: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> CopilotExecuteResponse:
    """Execute a single human-confirmed Tier 1 / Tier 2 action with strict RBAC checks."""
    action = (payload.action_type or "").strip()
    data = payload.payload or {}
    is_mgr = _is_manager(membership)

    if action not in ALLOWED_ACTION_TYPES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unsupported action: {action}")
    if not is_mgr and action in MANAGER_ONLY_ACTIONS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only agency owners or managers can perform this action.",
        )

    # 1. Create Client
    if action == "create_client":
        name = str(data.get("business_name") or "").strip()
        if not name:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="business_name is required")
        client = Client(
            agency_id=agency_id,
            business_name=name,
            industry=str(data.get("industry")).strip() if data.get("industry") else None,
            website=str(data.get("website")).strip() if data.get("website") else None,
            status=ClientStatus.onboarding,
        )
        db.add(client)
        await db.commit()
        await db.refresh(client)
        return CopilotExecuteResponse(
            success=True,
            message=f"Created client workspace '{client.business_name}'. Next: fill Brand Details & Contract.",
            navigate_to=f"/clients/{client.id}",
            result={"client_id": str(client.id)},
        )

    # 2. Create Task
    if action == "create_task":
        title = str(data.get("title") or "").strip()
        if not title:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="title is required")
        client_uuid = uuid.UUID(str(data["client_id"])) if data.get("client_id") else None
        assignee_uuid = uuid.UUID(str(data["assignee_id"])) if data.get("assignee_id") else None
        due = date.fromisoformat(str(data["due_date"])) if data.get("due_date") else None
        prio_str = str(data.get("priority") or "medium").lower()
        prio = TaskPriority(prio_str) if prio_str in TaskPriority._value2member_map_ else TaskPriority.medium
        task = Task(
            agency_id=agency_id,
            client_id=client_uuid,
            assignee_id=assignee_uuid,
            title=title,
            task_type=str(data.get("task_type") or "general"),
            due_date=due,
            priority=prio,
            status=TaskStatus.todo,
        )
        db.add(task)
        await db.commit()
        await db.refresh(task)
        return CopilotExecuteResponse(
            success=True,
            message=f"Created task '{task.title}'.",
            navigate_to=f"/tasks/{task.id}",
            result={"task_id": str(task.id)},
        )

    # 3. Bulk Assign Tasks
    if action == "bulk_assign_tasks":
        raw_ids = data.get("task_ids") or []
        raw_assignee = data.get("assignee_id")
        if not raw_ids or not raw_assignee:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="task_ids and assignee_id are required")
        assignee_uuid = uuid.UUID(str(raw_assignee))
        task_uuids = [uuid.UUID(str(tid)) for tid in raw_ids[:25]]
        res = await db.execute(select(Task).where(Task.id.in_(task_uuids), Task.agency_id == agency_id))
        updated = 0
        for t in res.scalars().all():
            t.assignee_id = assignee_uuid
            updated += 1
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Assigned {updated} task(s).",
            navigate_to="/tasks",
            result={"updated_count": updated},
        )

    # 4. Lock Brand Guidelines
    if action == "lock_brand_guidelines":
        raw_cid = data.get("client_id")
        if not raw_cid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="client_id is required")
        client = await db.get(Client, uuid.UUID(str(raw_cid)))
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        bp_res = await db.execute(
            select(BrandProfile)
            .where(BrandProfile.client_id == client.id)
            .order_by(BrandProfile.version.desc())
            .limit(1)
        )
        bp = bp_res.scalars().first()
        if not bp:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No Brand Profile found yet. Fill Brand Details first on the client page.",
            )
        bp.is_confirmed = True
        bp.confirmed_by_id = membership.user_id
        bp.confirmed_at = datetime.now(timezone.utc)
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Locked & confirmed Brand Guidelines for '{client.business_name}'.",
            navigate_to=f"/clients/{client.id}",
        )

    # 5. Create Contract
    if action == "create_contract":
        raw_cid = data.get("client_id")
        name = str(data.get("name") or "").strip() or "Monthly Retainer"
        if not raw_cid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="client_id is required")
        client = await db.get(Client, uuid.UUID(str(raw_cid)))
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        start = date.fromisoformat(str(data["start_date"])) if data.get("start_date") else date.today()
        duration = int(data.get("duration_days") or 30)
        end = start + timedelta(days=max(1, duration))
        fee = float(data["monthly_fee_inr"]) if data.get("monthly_fee_inr") is not None else None
        contract = Contract(
            client_id=client.id,
            name=name,
            start_date=start,
            end_date=end,
            monthly_fee_inr=fee,
            status=ContractStatus.active,
        )
        db.add(contract)
        await db.flush()
        raw_items = data.get("items") or []
        for it in raw_items[:12]:
            if isinstance(it, dict) and it.get("deliverable_type"):
                db.add(
                    ScopeItem(
                        contract_id=contract.id,
                        deliverable_type=str(it["deliverable_type"]),
                        platform=str(it.get("platform") or "instagram"),
                        monthly_quantity=max(1, int(it.get("monthly_quantity") or 1)),
                    )
                )
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Created active contract '{contract.name}' for '{client.business_name}' ({start.isoformat()} → {end.isoformat()}).",
            navigate_to=f"/clients/{client.id}",
            result={"contract_id": str(contract.id)},
        )

    # 5b. Delete Contract (Tier 2 high-risk)
    if action == "delete_contract":
        raw_ct_id = data.get("contract_id")
        if not raw_ct_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="contract_id is required")
        contract = await db.get(Contract, uuid.UUID(str(raw_ct_id)))
        if not contract:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
        client = await db.get(Client, contract.client_id)
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        cname = contract.name
        from sqlalchemy import delete as sql_delete
        await db.execute(sql_delete(ScopeItem).where(ScopeItem.contract_id == contract.id))
        await db.delete(contract)
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Deleted contract '{cname}' from '{client.business_name}'.",
            navigate_to=f"/clients/{client.id}",
        )

    # 6. Create Campaign Sprint
    if action == "create_campaign_sprint":
        raw_cid = data.get("client_id")
        name = str(data.get("name") or "").strip()
        if not raw_cid or not name:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="client_id and name are required")
        client = await db.get(Client, uuid.UUID(str(raw_cid)))
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        today_dt = date.today()
        camp = Campaign(
            client_id=client.id,
            name=name,
            objective=str(data.get("objective")).strip() if data.get("objective") else None,
            period_month=int(data.get("period_month") or today_dt.month),
            period_year=int(data.get("period_year") or today_dt.year),
            status=CampaignStatus.draft,
        )
        db.add(camp)
        await db.commit()
        await db.refresh(camp)
        return CopilotExecuteResponse(
            success=True,
            message=f"Created campaign sprint '{camp.name}' for '{client.business_name}'.",
            navigate_to=f"/campaigns?client_id={client.id}&campaign_id={camp.id}",
            result={"campaign_id": str(camp.id)},
        )

    # 7. Delete Campaign (Tier 2 high-risk)
    if action == "delete_campaign":
        raw_camp_id = data.get("campaign_id")
        if not raw_camp_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="campaign_id is required")
        camp = await db.get(Campaign, uuid.UUID(str(raw_camp_id)))
        if not camp:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
        client = await db.get(Client, camp.client_id)
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        cname = camp.name
        await db.delete(camp)
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Deleted campaign '{cname}'.",
            navigate_to="/campaigns",
        )

    # 8. Deliverable Scheduling & Lifecycle
    if action in ("schedule_deliverable", "update_deliverable_status"):
        raw_did = data.get("deliverable_id")
        if not raw_did:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="deliverable_id is required")
        deliv = await db.get(Deliverable, uuid.UUID(str(raw_did)))
        if not deliv:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deliverable not found")
        camp = await db.get(Campaign, deliv.campaign_id)
        client = await db.get(Client, camp.client_id) if camp else None
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if action == "schedule_deliverable":
            raw_at = data.get("scheduled_at")
            if not raw_at:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="scheduled_at is required")
            sched_dt = datetime.fromisoformat(str(raw_at).replace("Z", "+00:00"))
            deliv.scheduled_at = sched_dt
            deliv.status = DeliverableStatus.scheduled
            await db.commit()
            return CopilotExecuteResponse(
                success=True,
                message=f"Scheduled '{deliv.title}' for {sched_dt.strftime('%Y-%m-%d %H:%M UTC')}.",
                navigate_to="/calendar",
            )
        new_dst = str(data.get("status") or "").lower().strip()
        allowed_dst = {"client_review", "approved", "changes_requested", "cancelled"}
        if new_dst not in allowed_dst:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unsupported status: {new_dst}")
        deliv.status = DeliverableStatus(new_dst)
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Moved deliverable '{deliv.title}' to {new_dst.replace('_', ' ')}.",
            navigate_to="/approvals",
        )

    # 9. Community Inbox Comment Status
    if action == "mark_comment_status":
        raw_cm_id = data.get("comment_id")
        new_cm_st = str(data.get("status") or "resolved").lower().strip()
        if not raw_cm_id or new_cm_st not in ("resolved", "ignored", "hidden"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="comment_id and valid status are required")
        cm = await db.get(SocialComment, uuid.UUID(str(raw_cm_id)))
        if not cm or cm.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found")
        cm.status = EngagementStatus(new_cm_st)
        if new_cm_st == "hidden":
            cm.is_hidden = True
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Marked comment by @{cm.author_username} as {new_cm_st}.",
            navigate_to="/engagement",
        )

    # ── V3 Handlers: Clients, Brand, Contracts, Team, Campaigns, Review Email, Comments, Settings ──

    if action == "update_client":
        raw_cid = data.get("client_id")
        if not raw_cid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="client_id is required")
        client = await db.get(Client, uuid.UUID(str(raw_cid)))
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        if data.get("business_name"):
            client.business_name = str(data["business_name"]).strip()
        if data.get("industry"):
            client.industry = str(data["industry"]).strip()
        if data.get("website"):
            client.website = str(data["website"]).strip()
        if data.get("status") and str(data["status"]).lower() in ClientStatus._value2member_map_:
            client.status = ClientStatus(str(data["status"]).lower())
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Updated client '{client.business_name}'.",
            navigate_to=f"/clients/{client.id}",
        )

    if action == "delete_client":
        raw_cid = data.get("client_id")
        if not raw_cid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="client_id is required")
        client = await db.get(Client, uuid.UUID(str(raw_cid)))
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        cname = client.business_name
        from app.routers.clients import delete_client as cascade_delete_client
        await cascade_delete_client(agency_id=agency_id, client_id=client.id, _=membership, db=db)
        return CopilotExecuteResponse(
            success=True,
            message=f"Deleted client workspace '{cname}'.",
            navigate_to="/clients",
        )

    if action == "update_brand_profile":
        raw_cid = data.get("client_id")
        if not raw_cid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="client_id is required")
        client = await db.get(Client, uuid.UUID(str(raw_cid)))
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        bp_res = await db.execute(
            select(BrandProfile).where(BrandProfile.client_id == client.id).order_by(BrandProfile.version.desc()).limit(1)
        )
        bp = bp_res.scalars().first()
        if not bp:
            bp = BrandProfile(client_id=client.id, version=1)
            db.add(bp)
        if data.get("brand_voice") is not None:
            bp.brand_voice = str(data["brand_voice"]).strip()[:2000]
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Updated Brand Profile for '{client.business_name}'.",
            navigate_to=f"/clients/{client.id}",
        )

    if action == "edit_contract":
        raw_ct_id = data.get("contract_id")
        if not raw_ct_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="contract_id is required")
        contract = await db.get(Contract, uuid.UUID(str(raw_ct_id)))
        if not contract:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
        client = await db.get(Client, contract.client_id)
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if data.get("name"):
            contract.name = str(data["name"]).strip()
        if data.get("start_date"):
            contract.start_date = date.fromisoformat(str(data["start_date"]))
        if data.get("end_date"):
            contract.end_date = date.fromisoformat(str(data["end_date"]))
        if data.get("monthly_fee_inr") is not None and str(data["monthly_fee_inr"]).strip() != "":
            contract.monthly_fee_inr = float(data["monthly_fee_inr"])
        if data.get("status") and str(data["status"]).lower() in ContractStatus._value2member_map_:
            contract.status = ContractStatus(str(data["status"]).lower())
        if data.get("revision_allowance") is not None and str(data["revision_allowance"]).strip() != "":
            contract.revision_allowance = max(0, int(data["revision_allowance"]))
        if data.get("notes") is not None:
            contract.notes = str(data["notes"]).strip()[:2000]
        if isinstance(data.get("items"), list) and data["items"]:
            await db.execute(sql_delete(ScopeItem).where(ScopeItem.contract_id == contract.id))
            for it in data["items"][:12]:
                if isinstance(it, dict) and it.get("deliverable_type"):
                    db.add(
                        ScopeItem(
                            contract_id=contract.id,
                            deliverable_type=str(it["deliverable_type"]),
                            platform=str(it.get("platform") or "instagram"),
                            monthly_quantity=max(1, int(it.get("monthly_quantity") or 1)),
                        )
                    )
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Updated contract '{contract.name}' for '{client.business_name}'.",
            navigate_to=f"/clients/{client.id}",
        )

    if action == "invite_client_reviewer":
        import secrets
        from app.core.security import hash_password
        raw_cid = data.get("client_id")
        email_clean = str(data.get("email") or "").lower().strip()
        if not raw_cid or not email_clean:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="client_id and email are required")
        client = await db.get(Client, uuid.UUID(str(raw_cid)))
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        u_res = await db.execute(select(User).where(User.email == email_clean))
        target_user = u_res.scalar_one_or_none()
        if target_user is None:
            target_user = User(
                id=uuid.uuid4(),
                email=email_clean,
                full_name=str(data.get("full_name") or email_clean.split("@")[0]).strip(),
                hashed_password=hash_password(secrets.token_urlsafe(24)),
                is_active=True,
                is_verified=True,
            )
            db.add(target_user)
            await db.flush()
        cr_res = await db.execute(
            select(ClientReviewer).where(ClientReviewer.client_id == client.id, ClientReviewer.user_id == target_user.id)
        )
        if cr_res.scalars().first() is None:
            db.add(ClientReviewer(id=uuid.uuid4(), client_id=client.id, user_id=target_user.id))
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Added reviewer '{email_clean}' for '{client.business_name}'.",
            navigate_to=f"/clients/{client.id}",
        )

    if action == "add_team_member":
        import secrets
        from app.core.security import hash_password
        email_clean = str(data.get("email") or "").lower().strip()
        if not email_clean:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="email is required")
        role_str = str(data.get("role") or "writer").lower().strip()
        if role_str not in RoleEnum._value2member_map_:
            role_str = "writer"
        u_res = await db.execute(select(User).where(User.email == email_clean))
        target_user = u_res.scalar_one_or_none()
        if target_user is None:
            target_user = User(
                id=uuid.uuid4(),
                email=email_clean,
                full_name=str(data.get("full_name") or email_clean.split("@")[0]).strip(),
                hashed_password=hash_password(secrets.token_urlsafe(24)),
                is_active=True,
            )
            db.add(target_user)
            await db.flush()
        m_res = await db.execute(
            select(Membership).where(Membership.agency_id == agency_id, Membership.user_id == target_user.id)
        )
        existing_mem = m_res.scalar_one_or_none()
        if existing_mem:
            existing_mem.is_active = True
            existing_mem.role = RoleEnum(role_str)
        else:
            db.add(
                Membership(
                    id=uuid.uuid4(),
                    agency_id=agency_id,
                    user_id=target_user.id,
                    role=RoleEnum(role_str),
                    is_active=True,
                )
            )
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Added team member '{target_user.full_name or email_clean}' ({role_str.replace('_', ' ')}).",
            navigate_to="/team",
        )

    if action == "change_member_role":
        raw_uid = data.get("user_id")
        role_str = str(data.get("role") or "").lower().strip()
        if not raw_uid or role_str not in RoleEnum._value2member_map_:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="user_id and valid role are required")
        m_res = await db.execute(
            select(Membership).where(Membership.agency_id == agency_id, Membership.user_id == uuid.UUID(str(raw_uid)))
        )
        mem = m_res.scalar_one_or_none()
        if not mem:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team member not found")
        mem.role = RoleEnum(role_str)
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Updated member role to {role_str.replace('_', ' ')}.",
            navigate_to="/team",
        )

    if action == "remove_team_member":
        raw_uid = data.get("user_id")
        if not raw_uid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="user_id is required")
        if str(raw_uid) == str(membership.user_id):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot remove yourself.")
        m_res = await db.execute(
            select(Membership).where(Membership.agency_id == agency_id, Membership.user_id == uuid.UUID(str(raw_uid)))
        )
        mem = m_res.scalar_one_or_none()
        if not mem:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team member not found")
        await db.delete(mem)
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message="Removed team member from agency workspace.",
            navigate_to="/team",
        )

    if action == "edit_campaign":
        raw_camp_id = data.get("campaign_id")
        if not raw_camp_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="campaign_id is required")
        camp = await db.get(Campaign, uuid.UUID(str(raw_camp_id)))
        if not camp:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
        client = await db.get(Client, camp.client_id)
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if data.get("name"):
            camp.name = str(data["name"]).strip()
        if data.get("objective") is not None:
            camp.objective = str(data["objective"]).strip()[:1000]
        if data.get("status") and str(data["status"]).lower() in CampaignStatus._value2member_map_:
            camp.status = CampaignStatus(str(data["status"]).lower())
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Updated campaign '{camp.name}'.",
            navigate_to=f"/campaign-plans?campaign_id={camp.id}",
        )

    if action == "push_campaign_to_production":
        raw_camp_id = data.get("campaign_id")
        if not raw_camp_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="campaign_id is required")
        from app.routers.campaigns import convert_campaign_to_tasks
        conv_res = await convert_campaign_to_tasks(
            agency_id=agency_id,
            campaign_id=uuid.UUID(str(raw_camp_id)),
            payload=None,
            _=membership,
            db=db,
        )
        return CopilotExecuteResponse(
            success=True,
            message=f"Pushed entire campaign to production ({conv_res.deliverables_created} deliverables, {conv_res.tasks_created} tasks created).",
            navigate_to="/tasks",
        )

    if action == "create_deliverable":
        raw_camp_id = data.get("campaign_id")
        title = str(data.get("title") or "").strip()
        if not raw_camp_id or not title:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="campaign_id and title are required")
        camp = await db.get(Campaign, uuid.UUID(str(raw_camp_id)))
        if not camp:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
        client = await db.get(Client, camp.client_id)
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        dtype = str(data.get("deliverable_type") or "story").lower().strip()
        plat = str(data.get("platform") or "instagram").lower().strip()
        pdate = date.fromisoformat(str(data["planned_date"])) if data.get("planned_date") else None
        raw_st = str(data.get("status") or "approved").lower().strip()
        allowed_init = {"client_review", "approved", "in_production", "not_started"}
        init_status = DeliverableStatus(raw_st) if raw_st in allowed_init else DeliverableStatus.approved
        deliv = Deliverable(
            id=uuid.uuid4(),
            campaign_id=camp.id,
            title=title[:255],
            deliverable_type=dtype,
            platform=plat,
            planned_date=pdate,
            status=init_status,
        )
        db.add(deliv)
        await db.commit()
        await db.refresh(deliv)
        return CopilotExecuteResponse(
            success=True,
            message=f"Created {dtype} deliverable '{deliv.title}' on {plat} ({init_status.value.replace('_', ' ')}) under '{camp.name}'.",
            navigate_to=f"/approvals" if init_status in (DeliverableStatus.client_review, DeliverableStatus.approved) else f"/deliverables/{deliv.id}",
            result={"deliverable_id": str(deliv.id)},
        )

    if action == "send_review_email":
        raw_did = data.get("deliverable_id")
        if not raw_did:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="deliverable_id is required")
        deliv = await db.get(Deliverable, uuid.UUID(str(raw_did)))
        if not deliv:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deliverable not found")
        camp = await db.get(Campaign, deliv.campaign_id)
        client = await db.get(Client, camp.client_id) if camp else None
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        from app.routers.review import send_deliverable_review_invite
        email_res = await send_deliverable_review_invite(
            deliverable=deliv,
            client=client,
            agency_id=agency_id,
            created_by_id=membership.user_id,
            db=db,
            recipient_email=str(data.get("recipient_email")).strip() if data.get("recipient_email") else None,
            custom_note=str(data.get("custom_note")).strip() if data.get("custom_note") else None,
        )
        return CopilotExecuteResponse(
            success=bool(email_res.sent),
            message=(
                f"Sent review link email for '{deliv.title}' to {email_res.recipient_email}."
                if email_res.sent
                else (email_res.error or f"Could not send email for '{deliv.title}'.")
            ),
            navigate_to="/approvals",
        )

    if action == "add_deliverable_comment":
        raw_did = data.get("deliverable_id")
        msg_text = str(data.get("message") or "").strip()
        if not raw_did or not msg_text:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="deliverable_id and message are required")
        deliv = await db.get(Deliverable, uuid.UUID(str(raw_did)))
        if not deliv:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deliverable not found")
        camp = await db.get(Campaign, deliv.campaign_id)
        client = await db.get(Client, camp.client_id) if camp else None
        if not client or client.agency_id != agency_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        db.add(
            DeliverableComment(
                id=uuid.uuid4(),
                deliverable_id=deliv.id,
                author_id=membership.user_id,
                message=msg_text[:2000],
                is_internal=True,
            )
        )
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Added internal comment on '{deliv.title}'.",
            navigate_to="/approvals",
        )

    if action == "update_agency_settings":
        agency = await db.get(Agency, agency_id)
        if not agency:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agency not found")
        if data.get("name"):
            agency.name = str(data["name"]).strip()[:255]
        if data.get("timezone"):
            agency.timezone = str(data["timezone"]).strip()[:64]
        if data.get("brand_color"):
            agency.brand_color = str(data["brand_color"]).strip()[:32]
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Updated settings for '{agency.name}'.",
            navigate_to="/settings",
        )

    # Actions requiring an existing task_id
    raw_task_id = data.get("task_id")
    if not raw_task_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="task_id is required")
    try:
        task_uuid = uuid.UUID(str(raw_task_id))
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid task_id")

    task = await db.get(Task, task_uuid)
    if not task or task.agency_id != agency_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    if not is_mgr and task.assignee_id != membership.user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only modify your own assigned tasks.")

    if action == "edit_task":
        if data.get("title"):
            task.title = str(data["title"]).strip()[:255]
        if data.get("priority") and str(data["priority"]).lower() in TaskPriority._value2member_map_:
            task.priority = TaskPriority(str(data["priority"]).lower())
        if data.get("task_type"):
            task.task_type = str(data["task_type"]).strip()[:100]
        if data.get("due_date"):
            task.due_date = date.fromisoformat(str(data["due_date"]))
        if data.get("notes") is not None:
            task.notes = str(data["notes"]).strip()
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Updated task '{task.title}'.",
            navigate_to=f"/tasks/{task.id}",
        )

    if action == "assign_task":
        raw_assignee = data.get("assignee_id")
        task.assignee_id = uuid.UUID(str(raw_assignee)) if raw_assignee else None
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Updated assignee for '{task.title}'.",
            navigate_to=f"/tasks/{task.id}",
        )

    if action == "reschedule_task":
        raw_due = data.get("due_date")
        if not raw_due:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="due_date is required")
        task.due_date = date.fromisoformat(str(raw_due))
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Rescheduled '{task.title}' to {task.due_date.isoformat()}.",
            navigate_to=f"/tasks/{task.id}",
        )

    if action == "update_task_status":
        new_status = str(data.get("status") or "").lower().strip()
        if new_status not in TaskStatus._value2member_map_:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid status: {new_status}")
        if not is_mgr and new_status not in ("in_progress", "internal_review"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Specialists can only move tasks to 'in_progress' or 'internal_review'.",
            )
        task.status = TaskStatus(new_status)
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Moved '{task.title}' to {new_status.replace('_', ' ')}.",
            navigate_to=f"/tasks/{task.id}",
        )

    if action == "approve_task_step":
        task.status = TaskStatus.approved
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Approved '{task.title}' and unlocked the next step.",
            navigate_to=f"/tasks/{task.id}",
        )

    if action == "request_task_revision":
        feedback = str(data.get("feedback") or "").strip()
        task.status = TaskStatus.changes_requested
        if feedback:
            task.notes = f"{(task.notes or '').strip()}\n\n[Revision Requested]: {feedback}".strip()
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Requested revision on '{task.title}'.",
            navigate_to=f"/tasks/{task.id}",
        )

    if action == "undo_task_approval":
        task.status = TaskStatus.internal_review
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Undid approval on '{task.title}' — moved back to Internal Review.",
            navigate_to=f"/tasks/{task.id}",
        )

    if action == "delete_task":
        title = task.title
        await db.delete(task)
        await db.commit()
        return CopilotExecuteResponse(
            success=True,
            message=f"Deleted task '{title}'.",
            navigate_to="/tasks",
        )

    if action == "generate_task_metadata":
        from app.routers.tasks import TaskMetadataGenerateRequest, generate_task_metadata
        meta = await generate_task_metadata(
            agency_id=agency_id,
            task_id=task.id,
            payload=TaskMetadataGenerateRequest(
                context_text=task.notes or task.title,
                platform="instagram",
                deliverable_type="reel",
            ),
            _=membership,
            db=db,
        )
        return CopilotExecuteResponse(
            success=True,
            message=f"Generated {len(meta.titles)} titles and {len(meta.hashtags)} hashtags for '{task.title}'.",
            navigate_to=f"/tasks/{task.id}",
            result={"titles": meta.titles, "hashtags": meta.hashtags},
        )

    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unhandled action")
