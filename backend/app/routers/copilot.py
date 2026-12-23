from __future__ import annotations

import logging
import uuid
from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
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


class CopilotChatRequest(BaseModel):
    messages: list[CopilotMessage] = Field(min_length=1)
    current_path: str | None = None
    client_id: uuid.UUID | None = None


class CopilotChatResponse(BaseModel):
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
        "caller_role": role_val,
        "is_manager_or_owner": is_mgr,
        "clients": client_summaries,
        "overdue_tasks": overdue_tasks[:15],
        "unassigned_tasks": unassigned_tasks[:15],
        "active_tasks": active_tasks[:20],
        "pending_approvals": pending_approvals,
        "team_members": team,
    }


@router.post("/chat", response_model=CopilotChatResponse)
async def copilot_chat(
    agency_id: uuid.UUID,
    payload: CopilotChatRequest,
    membership: Membership = Depends(require_agency_member),
    db: AsyncSession = Depends(get_db),
) -> CopilotChatResponse:
    """Read workspace snapshot and propose safe, RBAC-scoped answers & confirmation cards."""
    snapshot = await _build_workspace_snapshot(agency_id, membership, db)
    is_mgr = bool(snapshot["is_manager_or_owner"])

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

    convo = "\n".join(f"{m.role.upper()}: {m.content}" for m in payload.messages[-8:])
    page_guide = _describe_current_page(payload.current_path)
    focus_context = f"\nCURRENTLY VIEWED CLIENT ID: {payload.client_id}" if payload.client_id else ""
    system_prompt = (
        "You are Breiva Copilot, a concise, practical AI operations assistant for a marketing agency.\n"
        "RULES:\n"
        "1. Answer questions directly using ONLY the live workspace snapshot JSON below. Never invent clients, tasks, or counts.\n"
        "2. FORMAT CLEANLY using short Markdown:\n"
        "   - Use a brief bold heading (e.g. **Pending Client Approvals (1)**)\n"
        "   - Put each item on its own bullet (`- `), never a single dense paragraph\n"
        "   - Add a blank line between sections and keep each bullet crisp (1 line max).\n"
        "3. For any mutation (create/assign/reschedule/status change/undo/delete/AI metadata), DO NOT say it is already done. "
        "Instead emit a `pending_actions` card so the human can click Confirm.\n"
        "4. If the user asks how to do something that does NOT have an automated tool (e.g. connect Meta OAuth, edit a contract, upload from Google Drive, export Pitch Deck PDF), "
        "give clear numbered step-by-step clicks tailored to their CURRENT PAGE GUIDE below and include the right link.\n"
        "5. Mark `delete_task` as `tier: 'tier2'`. All other actions are `tier: 'tier1'`.\n"
        "6. Respect the caller's role strictly. If a specialist requests a manager-only action (like creating a client or deleting a task), refuse politely.\n"
        "7. Provide 0-3 accurate internal `links` (valid routes: /dashboard, /clients, /clients/{id}, /campaigns, /campaign-plans, /tasks, /tasks/{id}, /approvals, /calendar, /reports, /team, /settings).\n"
        "8. Use exact UUIDs from the snapshot inside `payload`.\n\n"
        f"CURRENT PAGE GUIDE:\n{page_guide}{focus_context}\n\n"
        f"ALLOWED ACTIONS FOR CALLER ROLE ({snapshot['caller_role']}):\n{allowed_actions_doc}\n"
        f"LIVE WORKSPACE SNAPSHOT:\n{snapshot}\n\n"
        f"CONVERSATION:\n{convo}"
    )

    try:
        output = await invoke_structured_llm(
            prompt=system_prompt,
            schema_class=CopilotLLMOutput,
            temperature=0.2,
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

    return CopilotChatResponse(
        reply=(output.reply or "").strip(),
        links=(output.links or [])[:3],
        pending_actions=safe_actions[:4],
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
