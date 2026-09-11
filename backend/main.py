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
from app.cron.scheduler import start_scheduler, stop_scheduler
from app.routers.referrals import router as referrals_router

from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware


load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger("dataagentx")

limiter = Limiter(key_func=get_remote_address)

# ── Env validation ───────────────────────────
def _validate_env():
    critical = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "OPENAI_API_KEY"]
    missing = [k for k in critical if not os.getenv(k)]
    if missing:
        logger.warning("Missing critical env vars: %s", missing)

    shopify = ["SHOPIFY_API_KEY", "SHOPIFY_API_SECRET", "APP_HOST", "FRONTEND_URL"]
    missing_s = [k for k in shopify if not os.getenv(k)]
    if missing_s:
        logger.warning("Missing Shopify vars: %s", missing_s)

_validate_env()

# ── Lifespan ─────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("DataAgent X API starting...")

    # Start weekly scheduler
    try:
        start_scheduler()
        logger.info("Scheduler started ✅ — Weekly sync: Mon 2am UTC")
    except Exception as exc:
        logger.error("Scheduler failed to start: %s", exc)

    yield

    # Shutdown
    try:
        stop_scheduler()
    except Exception:
        pass

    logger.info("DataAgent X API shutting down...")

# ── App ──────────────────────────────────────
is_prod = os.getenv("ENV") == "production"

app = FastAPI(
    title="DataAgent X API",
    version="2.3-prod",
    lifespan=lifespan,
    docs_url=None if is_prod else "/docs",
    redoc_url=None if is_prod else "/redoc",
)

# Attach limiter AFTER app creation
app.state.limiter = limiter

# ── CORS ─────────────────────────────────────
cors_raw = os.getenv("CORS_ORIGINS", "*")
cors_origins = [o.strip() for o in cors_raw.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False if "*" in cors_origins else True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Rate limiting ────────────────────────────
app.add_middleware(SlowAPIMiddleware)

app.add_exception_handler(
    RateLimitExceeded,
    lambda request, exc: JSONResponse(
        status_code=429,
        content={"message": "Too many requests. Please slow down."},
    ),
)

# ── Request logging ──────────────────────────
@app.middleware("http")
async def log_requests(request: Request, call_next):
    rid = str(uuid.uuid4())[:8]
    request.state.request_id = rid
    start = time.time()
    logger.info("[%s] → %s %s", rid, request.method, request.url.path)
    try:
        response = await call_next(request)
        ms = (time.time() - start) * 1000
        logger.info("[%s] ← %s (%.0fms)", rid, response.status_code, ms)
        response.headers["X-Request-ID"] = rid
        return response
    except Exception as exc:
        ms = (time.time() - start) * 1000
        logger.error("[%s] ✗ %s (%.0fms)", rid, exc, ms)
        raise

# ── Global error handler ─────────────────────
@app.exception_handler(Exception)
async def global_error(request: Request, exc: Exception):
    rid = getattr(request.state, "request_id", "?")
    logger.error("[%s] Crash: %s", rid, exc, exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"message": "Internal server error", "request_id": rid},
    )

# ── Health ───────────────────────────────────
@app.get("/")
def home():
    return {"status": "DataAgent X running", "version": "2.3-prod"}

@app.get("/health")
def health():
    return {"status": "ok", "timestamp": time.time()}

# ── Routes ───────────────────────────────────
app.include_router(analyze_router,  prefix="/analyze",  tags=["ML"])
app.include_router(chat_router,     prefix="/chat",     tags=["Chat"])
app.include_router(upload_router,   prefix="/upload",   tags=["Upload"])
app.include_router(alerts_router,   prefix="/alerts",   tags=["Alerts"])
app.include_router(shopify_router,  prefix="/shopify",  tags=["Shopify"])
app.include_router(export_router,   prefix="/export",   tags=["Export"])
app.include_router(billing_router,  prefix="/billing",  tags=["Billing"])
app.include_router(
    referrals_router,
    prefix="/referrals",
    tags=["Referrals"],
)
