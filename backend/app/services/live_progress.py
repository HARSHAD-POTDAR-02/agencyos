from __future__ import annotations

import threading
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Any

_LOCK = threading.Lock()
_RUN_EVENTS: dict[str, deque[dict[str, Any]]] = defaultdict(lambda: deque(maxlen=80))
_MAX_TRACKED_RUNS = 200


def emit_live_event(
    run_id: uuid.UUID | str | None,
    agent: str,
    action: str,
    detail: str | None = None,
    status: str = "running",
) -> None:
    """Record a granular live agent activity event for real-time Studio UI streaming."""
    if not run_id:
        return
    key = str(run_id)
    evt = {
        "id": f"{key}-{datetime.now(timezone.utc).timestamp()}",
        "agent": agent,
        "action": action,
        "detail": detail,
        "status": status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    with _LOCK:
        if key not in _RUN_EVENTS and len(_RUN_EVENTS) >= _MAX_TRACKED_RUNS:
            oldest_key = next(iter(_RUN_EVENTS))
            _RUN_EVENTS.pop(oldest_key, None)
        _RUN_EVENTS[key].append(evt)


def get_live_events(run_id: uuid.UUID | str | None) -> list[dict[str, Any]]:
    """Return all recorded live activity events for a workflow run."""
    if not run_id:
        return []
    key = str(run_id)
    with _LOCK:
        return list(_RUN_EVENTS.get(key, []))
