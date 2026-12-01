from __future__ import annotations

import time
from collections import defaultdict
from fastapi import HTTPException, Request, status

from app.core.config import settings

# In-memory sliding window store keyed by "{scope}:{client_ip}"
_RATE_BUCKETS: dict[str, list[float]] = defaultdict(list)


def rate_limit(max_requests: int, window_seconds: int = 60, scope: str = "global"):
    """
    FastAPI dependency factory enforcing an IP-scoped sliding-window rate limit.
    Skips enforcement in automated test environments unless explicitly enabled.
    """
    async def _limiter(request: Request) -> None:
        if settings.APP_ENV == "test":
            return
        client_ip = request.client.host if request.client else "unknown"
        key = f"{scope}:{client_ip}"
        now = time.monotonic()
        cutoff = now - window_seconds
        recent = [ts for ts in _RATE_BUCKETS[key] if ts > cutoff]
        if len(recent) >= max_requests:
            _RATE_BUCKETS[key] = recent
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many requests. Please wait {window_seconds} seconds and try again.",
            )
        recent.append(now)
        _RATE_BUCKETS[key] = recent

    return _limiter
