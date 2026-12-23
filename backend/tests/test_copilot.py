from types import SimpleNamespace
import uuid

import pytest
from fastapi import HTTPException

from app.routers.copilot import (
    CopilotExecuteRequest,
    HIGH_RISK_ACTIONS,
    MANAGER_ONLY_ACTIONS,
    _describe_current_page,
    _is_manager,
    copilot_execute,
)


def test_describe_current_page_guides():
    assert "Connect via Meta" in _describe_current_page("/clients/1234")
    assert "AI Titles & Hashtags" in _describe_current_page("/tasks/abcd")
    assert "30-Day Calendar" in _describe_current_page("/campaign-plans")
    assert "Dashboard" in _describe_current_page("/dashboard")


def _membership(role: str):
    return SimpleNamespace(role=role, user_id=uuid.uuid4())


def test_is_manager_roles():
    assert _is_manager(_membership("owner")) is True
    assert _is_manager(_membership("manager")) is True
    assert _is_manager(_membership("account_manager")) is True
    assert _is_manager(_membership("video_editor")) is False
    assert _is_manager(_membership("scriptwriter")) is False


def test_high_risk_and_manager_sets():
    assert "delete_task" in HIGH_RISK_ACTIONS
    assert "create_client" in MANAGER_ONLY_ACTIONS
    assert "undo_task_approval" in MANAGER_ONLY_ACTIONS


@pytest.mark.asyncio
async def test_specialist_blocked_from_create_client():
    with pytest.raises(HTTPException) as exc:
        await copilot_execute(
            agency_id=uuid.uuid4(),
            payload=CopilotExecuteRequest(
                action_type="create_client",
                payload={"business_name": "Unauthorized Corp"},
            ),
            membership=_membership("video_editor"),
            db=None,  # should fail RBAC before touching DB
        )
    assert exc.value.status_code == 403


@pytest.mark.asyncio
async def test_specialist_blocked_from_delete_task():
    with pytest.raises(HTTPException) as exc:
        await copilot_execute(
            agency_id=uuid.uuid4(),
            payload=CopilotExecuteRequest(
                action_type="delete_task",
                payload={"task_id": str(uuid.uuid4())},
            ),
            membership=_membership("scriptwriter"),
            db=None,
        )
    assert exc.value.status_code == 403


@pytest.mark.asyncio
async def test_unsupported_action_rejected():
    with pytest.raises(HTTPException) as exc:
        await copilot_execute(
            agency_id=uuid.uuid4(),
            payload=CopilotExecuteRequest(action_type="drop_database", payload={}),
            membership=_membership("owner"),
            db=None,
        )
    assert exc.value.status_code == 400
