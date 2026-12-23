from __future__ import annotations

import logging
import re
import uuid
from datetime import date, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.dependencies import require_agency_member
from app.core.llm import invoke_structured_llm
from app.models.user import Membership, User
from app.models.campaign import Campaign
from app.models.client import Client, ClientStatus
from app.models.contract import Contract
from app.models.copilot_memory import CopilotThread, CopilotThreadMessage
from app.models.deliverable import Deliverable, DeliverableStatus
from app.models.client_social_account import ClientSocialAccount
from app.models.task import Task, TaskPriority, TaskStatus

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/agencies/{agency_id}/copilot", tags=["copilot"])

MANAGER_ROLES = {"owner", "manager", "account_manager"}
ALLOWED_ACTION_TYPES = {
    "create_client",
    "create_task",
    "assign_task",
    "reschedule_task",
    "update_task_status",
    "undo_task_approval",
    "delete_task",
    "generate_task_metadata",
}
MANAGER_ONLY_ACTIONS = {
    "create_client",
    "delete_task",
    "assign_task",
    "undo_task_approval",
}
HIGH_RISK_ACTIONS = {"delete_task"}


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
    if has_pending_actions:
        past_tense = re.match(
            r"^(Created|Rescheduled|Deleted|Assigned|Updated|Moved|Generated|Undid)\b",
            text,
            flags=re.IGNORECASE,
        )
        if past_tense:
            text = (
                "I've prepared this action for your approval — click **Confirm** below to apply it:\n\n"
                f"- {text}"
            )
    return text


class CopilotMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class CopilotLink(BaseModel):
    label: str
    href: str


class CopilotPendingAction(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    tier: Literal["tier1", "tier2"] = "tier1"
    title: str
    summary: str
    action_type: Literal[
        "create_client",
        "create_task",
        "assign_task",
        "reschedule_task",
        "update_task_status",
        "undo_task_approval",
        "delete_task",
        "generate_task_metadata",
    ]
    payload: dict[str, Any] = Field(default_factory=dict)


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


class CopilotLLMOutput(BaseModel):
    reply: str = Field(description="Concise, helpful, plain-English answer (max 6 short lines).")
    links: list[CopilotLink] = Field(default_factory=list, description="0-3 helpful internal navigation links.")
    pending_actions: list[CopilotPendingAction] = Field(
        default_factory=list,
        description="Structured mutation cards awaiting explicit human confirmation. Never pretend they already ran.",
    )
    active_subject: CopilotActiveSubject | None = Field(
        default=None,
        description="The specific client, task, campaign, or deliverable this turn is focused on (for follow-up memory).",
    )


class CopilotExecuteRequest(BaseModel):
    action_type: str
    payload: dict[str, Any] = Field(default_factory=dict)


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
    social_by_client: set[uuid.UUID] = set()
    if client_ids:
        ct_res = await db.execute(
            select(Contract.client_id).where(Contract.client_id.in_(client_ids))
        )
        contracts_by_client = set(ct_res.scalars().all())
        soc_res = await db.execute(
            select(ClientSocialAccount.client_id).where(ClientSocialAccount.client_id.in_(client_ids))
        )
        social_by_client = set(soc_res.scalars().all())

    client_summaries = []
    for c in clients:
        missing = []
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
                "missing_setup": missing,
            }
        )

    # Tasks (specialists only see their own assigned tasks)
    task_query = select(Task).where(Task.agency_id == agency_id).order_by(Task.created_at.desc()).limit(40)
    if not is_mgr:
        task_query = task_query.where(Task.assignee_id == membership.user_id)
    tasks_res = await db.execute(task_query)
    tasks = list(tasks_res.scalars().all())

    overdue_tasks = []
    unassigned_tasks = []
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
        if st not in ("done",):
            active_tasks.append(item)

    # Deliverables awaiting client approval
    pending_approvals: list[dict[str, Any]] = []
    if is_mgr and client_ids:
        deliv_res = await db.execute(
            select(Deliverable, Campaign.client_id)
            .join(Campaign, Deliverable.campaign_id == Campaign.id)
            .where(
                Campaign.client_id.in_(client_ids),
                Deliverable.status.in_([DeliverableStatus.client_review, DeliverableStatus.changes_requested]),
            )
            .limit(20)
        )
        for d, cid in deliv_res.all():
            pending_approvals.append(
                {
                    "id": str(d.id),
                    "title": d.title,
                    "status": d.status.value if hasattr(d.status, "value") else str(d.status),
                    "client": client_map.get(str(cid), "Unknown"),
                    "platform": d.platform,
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
        "overdue_tasks": overdue_tasks[:15],
        "unassigned_tasks": unassigned_tasks[:15],
        "active_tasks": active_tasks[:20],
        "pending_approvals": pending_approvals,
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
                        "title": camp.title,
                        "status": camp.status.value if hasattr(camp.status, "value") else str(camp.status),
                        "client_id": str(cl.id),
                        "client_name": cl.business_name,
                    },
                    CopilotActiveSubject(entity_type="campaign", entity_id=str(camp.id), label=camp.title),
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
        .order_by(CopilotThreadMessage.created_at.desc())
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
        "- create_client: payload {business_name, industry?, website?}\n"
        "- create_task: payload {title, client_id?, task_type?, due_date? (YYYY-MM-DD), priority?, assignee_id?}\n"
        "- assign_task: payload {task_id, assignee_id}\n"
        "- reschedule_task: payload {task_id, due_date (YYYY-MM-DD)}\n"
        "- update_task_status: payload {task_id, status (backlog|todo|in_progress|internal_review|changes_requested|approved|done)}\n"
        "- undo_task_approval: payload {task_id}\n"
        "- delete_task (tier2 high-risk): payload {task_id}\n"
        "- generate_task_metadata: payload {task_id}\n"
        if is_mgr
        else "- reschedule_task: payload {task_id, due_date (YYYY-MM-DD)} (own tasks only)\n"
        "- update_task_status: payload {task_id, status (in_progress|internal_review)} (own tasks only)\n"
        "- generate_task_metadata: payload {task_id} (own tasks only)\n"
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
        "6. MUTATIONS & PERMISSIONS:\n"
        "   - For ANY requested mutation (create_client, create_task, assign_task, reschedule_task, update_task_status, undo_task_approval, delete_task, generate_task_metadata), "
        "ALWAYS emit a `pending_actions` card so the human can click **Confirm** or **Cancel**.\n"
        "   - NEVER say the action already ran (do NOT start with 'Created', 'Rescheduled', 'Deleted', 'Updated', 'Assigned', 'Generated'). "
        "Instead write: 'Ready to <action> — review and click **Confirm** below.'\n"
        "   - Owners and Managers ARE fully authorized to emit ALL 8 allowed actions — NEVER refuse `create_client`, `delete_task`, or `generate_task_metadata` for an Owner or Manager.\n"
        "   - Mark `delete_task` as `tier: 'tier2'`. All other actions are `tier: 'tier1'`.\n"
        "   - If the caller is a specialist (non-manager), politely refuse manager-only actions.\n"
        "7. NON-AUTOMATED FLOWS: For flows without a tool (Meta OAuth, editing a contract, uploading from Google Drive, exporting Pitch Deck PDF), "
        "give clear numbered steps tailored to the CURRENT PAGE GUIDE below and include the right link.\n"
        "8. Provide 0-3 accurate internal `links` (valid routes: /dashboard, /clients, /clients/{id}, /campaigns, /campaign-plans, /tasks, /tasks/{id}, /approvals, /calendar, /reports, /team, /settings).\n"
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

    # Filter out any action types disallowed for caller role
    safe_actions: list[CopilotPendingAction] = []
    for act in output.pending_actions or []:
        if act.action_type not in ALLOWED_ACTION_TYPES:
            continue
        if not is_mgr and act.action_type in MANAGER_ONLY_ACTIONS:
            continue
        act.tier = "tier2" if act.action_type in HIGH_RISK_ACTIONS else "tier1"
        safe_actions.append(act)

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

    if latest_user_text:
        db.add(CopilotThreadMessage(thread_id=thread.id, role="user", content=latest_user_text))
    db.add(
        CopilotThreadMessage(
            thread_id=thread.id,
            role="assistant",
            content=clean_reply,
            links_json=[lnk.model_dump() for lnk in clean_links],
            pending_actions_json=[act.model_dump() for act in final_actions],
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
