from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
import logging

logger = logging.getLogger(__name__)

from app.core.config import settings
from app.core.database import async_engine, Base, AsyncSessionLocal
from app.core.websockets import ws_manager
from app.services.scheduler_coordinator import run_scheduler_worker
from app.services.metrics_worker import run_social_metrics_worker
from app.routers import (
    agencies,
    analytics,
    approvals,
    auth,
    campaigns,
    clients,
    copilot,
    deliverables,
    engagement,
    integrations,
    operational_workflows,
    portal,
    publishing,
    review,
    social,
    tasks,
    cortex,
    websockets,
    webhooks,
    waitlist,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Auto-create tables on startup only for local SQLite databases.
    # Remote PostgreSQL (Neon) uses pre-provisioned schemas / migrations.
    if "sqlite" in str(async_engine.url):
        async with async_engine.begin() as conn:
            from app import models as _models  # noqa: F401
            await conn.run_sync(Base.metadata.create_all)
    # Ensure upload directory exists
    Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)

    # Start background scheduler worker
    scheduler_stop_event = asyncio.Event()
    scheduler_task = asyncio.create_task(
        run_scheduler_worker(AsyncSessionLocal, stop_event=scheduler_stop_event)
    )
    app.state.scheduler_task = scheduler_task
    app.state.scheduler_stop_event = scheduler_stop_event

    # Start background Redis WebSocket pub/sub listener worker
    ws_stop_event = asyncio.Event()
    ws_task = asyncio.create_task(
        ws_manager.run_redis_listener(stop_event=ws_stop_event)
    )
    app.state.ws_task = ws_task
    app.state.ws_stop_event = ws_stop_event

    # Start background social metrics worker (periodic Meta Insights & comments backup poller)
    metrics_stop_event = asyncio.Event()
    metrics_task = asyncio.create_task(
        run_social_metrics_worker(AsyncSessionLocal, stop_event=metrics_stop_event)
    )
    app.state.metrics_task = metrics_task
    app.state.metrics_stop_event = metrics_stop_event

    yield

    # Stop metrics background worker on shutdown
    metrics_stop_event.set()
    metrics_task.cancel()
    try:
        await metrics_task
    except (asyncio.CancelledError, Exception):
        pass

    # Stop WebSocket background listener worker
    ws_stop_event.set()
    ws_task.cancel()
    try:
        await ws_task
    except (asyncio.CancelledError, Exception):
        pass

    # Stop scheduler background worker on shutdown
    scheduler_stop_event.set()
    scheduler_task.cancel()
    try:
        await scheduler_task
    except (asyncio.CancelledError, Exception):
        pass

    # Dispose the engine on shutdown
    await async_engine.dispose()


app = FastAPI(
    title="AgencyOS API",
    description="Multi-tenant SaaS backend for social media agencies.",
    version="1.0.0",
    lifespan=lifespan,
)

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
_is_production = settings.APP_ENV.lower() == "production"
_allowed_origins = [o.strip().rstrip("/") for o in settings.FRONTEND_URL.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins if _is_production else [],
    allow_origin_regex=None if _is_production else r"^https?://.*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled server exception on %s %s: %s", request.method, request.url.path, exc)
    detail = "Internal Server Error" if _is_production else f"Internal Server Error: {str(exc)}"
    origin = request.headers.get("origin", "").rstrip("/")
    cors_headers: dict[str, str] = {}
    if origin and (not _is_production or origin in _allowed_origins):
        cors_headers = {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Methods": "*",
            "Access-Control-Allow-Headers": "*",
        }
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": detail},
        headers=cors_headers,
    )

# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------
app.include_router(auth.router)
app.include_router(agencies.router)
app.include_router(clients.router)
app.include_router(campaigns.router)
app.include_router(tasks.router)
app.include_router(approvals.router)
app.include_router(deliverables.router)
app.include_router(integrations.router)
app.include_router(portal.router)
app.include_router(social.router)
app.include_router(publishing.router)
app.include_router(analytics.router)
app.include_router(analytics.public_router)
app.include_router(engagement.router)
app.include_router(review.router)
app.include_router(operational_workflows.router)
app.include_router(cortex.router)
app.include_router(copilot.router)
app.include_router(websockets.router)
app.include_router(webhooks.router)
app.include_router(waitlist.router)

# ---------------------------------------------------------------------------
# Static file serving for uploads
# ---------------------------------------------------------------------------
upload_path = Path(settings.UPLOAD_DIR)
upload_path.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(upload_path)), name="uploads")


# ---------------------------------------------------------------------------
# Health checks
# ---------------------------------------------------------------------------
@app.get("/health", tags=["meta"])
async def health_check() -> dict:
    """Lightweight liveness probe."""
    return {"status": "ok", "env": settings.APP_ENV}


@app.get("/healthz", tags=["meta"])
async def readiness_health_check(request: Request, response: Response) -> dict:
    """
    Comprehensive readiness check verifying database connectivity,
    object storage availability, and background scheduler worker status.
    Returns HTTP 200 when ready, HTTP 503 if primary dependencies fail.
    """
    db_status = "healthy"
    db_details = {}
    try:
        async with async_engine.connect() as conn:
            res = await conn.execute(text("SELECT 1"))
            val = res.scalar()
            db_details["connected"] = (val == 1)
            db_details["engine"] = "postgresql" if "postgresql" in str(async_engine.url) else "sqlite"
    except Exception as e:
        db_status = "unhealthy"
        db_details["connected"] = False
        db_details["error"] = str(e)

    storage_status = "healthy"
    storage_details = {}
    try:
        from app.services.storage_service import (
            _get_boto3_client,
            _get_bucket_name,
            is_remote_storage_active,
        )
        if is_remote_storage_active():
            storage_details["backend"] = settings.STORAGE_BACKEND
            storage_details["bucket"] = _get_bucket_name()
            s3 = _get_boto3_client()
            if s3:
                # Test connectivity to B2 / S3
                await asyncio.to_thread(s3.head_bucket, Bucket=_get_bucket_name())
                storage_details["remote_reachable"] = True
            else:
                storage_status = "degraded"
                storage_details["remote_reachable"] = False
        else:
            storage_details["backend"] = "local"
            storage_details["upload_dir_exists"] = Path(settings.UPLOAD_DIR).is_dir()
    except Exception as e:
        storage_status = "degraded"
        storage_details["remote_reachable"] = False
        storage_details["error"] = str(e)

    scheduler_task = getattr(request.app.state, "scheduler_task", None)
    scheduler_running = scheduler_task is not None and not scheduler_task.done()
    scheduler_status = "running" if scheduler_running else "stopped"

    overall_healthy = (db_status == "healthy")
    if not overall_healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return {
        "status": "healthy" if overall_healthy else "unhealthy",
        "environment": settings.APP_ENV,
        "database": {
            "status": db_status,
            **db_details,
        },
        "storage": {
            "status": storage_status,
            **storage_details,
        },
        "scheduler": {
            "status": scheduler_status,
        },
    }
