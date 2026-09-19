"""
DataAgent X — main.py (production-ready)
Added: Weekly auto-sync scheduler
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import logging
import os
import time
import uuid

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.routers.alerts import router as alerts_router
from app.routers.analyze import router as analyze_router
from app.routers.chat import router as chat_router
from app.routers.shopify import router as shopify_router
from app.routers.upload import router as upload_router
from app.routers.export import router as export_router
from app.routers.billing import router as billing_router
from app.routers.referrals import router as referrals_router

from app.cron.scheduler import start_scheduler, stop_scheduler

from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware


# ============================================================
# ENVIRONMENT
# ============================================================

load_dotenv()


# ============================================================
# LOGGING
# ============================================================

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)

logger = logging.getLogger("dataagentx")


# ============================================================
# RATE LIMITING
# ============================================================

limiter = Limiter(
    key_func=get_remote_address
)


# ============================================================
# ENV VALIDATION
# ============================================================

def _validate_env():
    critical = [
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "OPENAI_API_KEY",
    ]

    missing = [
        key for key in critical
        if not os.getenv(key)
    ]

    if missing:
        logger.warning(
            "Missing critical env vars: %s",
            missing,
        )

    shopify = [
        "SHOPIFY_API_KEY",
        "SHOPIFY_API_SECRET",
        "APP_HOST",
        "FRONTEND_URL",
    ]

    missing_shopify = [
        key for key in shopify
        if not os.getenv(key)
    ]

    if missing_shopify:
        logger.warning(
            "Missing Shopify vars: %s",
            missing_shopify,
        )


_validate_env()


# ============================================================
# LIFESPAN
# ============================================================

@asynccontextmanager
async def lifespan(app: FastAPI):

    logger.info("DataAgent X API starting...")

    # Start weekly scheduler
    try:
        start_scheduler()

        logger.info(
            "Scheduler started ✅ — Weekly sync: Mon 2am UTC"
        )

    except Exception as exc:

        logger.error(
            "Scheduler failed to start: %s",
            exc,
        )

    yield

    # Shutdown scheduler
    try:
        stop_scheduler()

    except Exception:
        pass

    logger.info(
        "DataAgent X API shutting down..."
    )


# ============================================================
# FASTAPI APP
# ============================================================

is_prod = os.getenv("ENV") == "production"

app = FastAPI(
    title="DataAgent X API",
    version="2.3-prod",
    lifespan=lifespan,
    docs_url=None if is_prod else "/docs",
    redoc_url=None if is_prod else "/redoc",
)


# ============================================================
# RATE LIMITER
# ============================================================

app.state.limiter = limiter


# ============================================================
# CORS
# ============================================================

cors_raw = os.getenv(
    "CORS_ORIGINS",
    "*",
)

cors_origins = [
    origin.strip()
    for origin in cors_raw.split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=(
        False
        if "*" in cors_origins
        else True
    ),
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================
# RATE LIMITING MIDDLEWARE
# ============================================================

app.add_middleware(
    SlowAPIMiddleware
)


@app.add_exception_handler(
    RateLimitExceeded,
    lambda request, exc: JSONResponse(
        status_code=429,
        content={
            "message": "Too many requests. Please slow down."
        },
    ),
)


# ============================================================
# REQUEST LOGGING
# ============================================================

@app.middleware("http")
async def log_requests(
    request: Request,
    call_next,
):
    request_id = str(uuid.uuid4())[:8]

    request.state.request_id = request_id

    start = time.time()

    logger.info(
        "[%s] → %s %s",
        request_id,
        request.method,
        request.url.path,
    )

    try:

        response = await call_next(request)

        elapsed_ms = (
            time.time() - start
        ) * 1000

        logger.info(
            "[%s] ← %s (%.0fms)",
            request_id,
            response.status_code,
            elapsed_ms,
        )

        response.headers[
            "X-Request-ID"
        ] = request_id

        return response

    except Exception as exc:

        elapsed_ms = (
            time.time() - start
        ) * 1000

        logger.error(
            "[%s] ✗ %s (%.0fms)",
            request_id,
            exc,
            elapsed_ms,
        )

        raise


# ============================================================
# GLOBAL ERROR HANDLER
# ============================================================

@app.exception_handler(Exception)
async def global_error(
    request: Request,
    exc: Exception,
):

    request_id = getattr(
        request.state,
        "request_id",
        "?",
    )

    logger.error(
        "[%s] Crash: %s",
        request_id,
        exc,
        exc_info=True,
    )

    return JSONResponse(
        status_code=500,
        content={
            "message": "Internal server error",
            "request_id": request_id,
        },
    )


# ============================================================
# HEALTH / ROOT
# ============================================================

@app.get("/")
def home():

    return {
        "status": "DataAgent X running",
        "version": "2.3-prod",
    }


@app.get("/health")
def health():

    return {
        "status": "ok",
        "timestamp": time.time(),
    }


# ============================================================
# ROUTES
# ============================================================

app.include_router(
    analyze_router,
    prefix="/analyze",
    tags=["ML"],
)

app.include_router(
    chat_router,
    prefix="/chat",
    tags=["Chat"],
)

app.include_router(
    upload_router,
    prefix="/upload",
    tags=["Upload"],
)

app.include_router(
    alerts_router,
    prefix="/alerts",
    tags=["Alerts"],
)

app.include_router(
    shopify_router,
    prefix="/shopify",
    tags=["Shopify"],
)

app.include_router(
    export_router,
    prefix="/export",
    tags=["Export"],
)

app.include_router(
    billing_router,
    prefix="/billing",
    tags=["Billing"],
)

app.include_router(
    referrals_router,
    prefix="/referrals",
    tags=["Referrals"],
)
