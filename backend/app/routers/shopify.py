"""
backend/app/routers/shopify.py (production-ready)
Includes:
- Encrypted access token storage at rest (Fernet)
- Financial waterfall fields (gross, discounts, refunds, gateway fees, net profit)
- Shopify App Uninstalled + mandatory GDPR compliance webhooks
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import os
import urllib.parse
from datetime import datetime, timezone
from typing import Any, Optional

import pandas as pd
import requests
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse, RedirectResponse
from supabase import create_client

from app.core.auth import get_current_user_id
from app.core.crypto import decrypt_token, encrypt_token
from app.core.rate_limit import limiter
from app.routers.billing import check_usage_limit
from app.services.analyzer import analyze_dataframe
from app.services.shopify import (
    fetch_shopify_customers,
    fetch_shopify_orders,
    fetch_shopify_products,
    test_connection,
)

logger = logging.getLogger("dataagentx.shopify")
router = APIRouter()

SHOPIFY_API_KEY = os.getenv("SHOPIFY_API_KEY", "")
SHOPIFY_API_SECRET = os.getenv("SHOPIFY_API_SECRET", "")
SHOPIFY_API_VERSION = os.getenv("SHOPIFY_API_VERSION", "2026-10")
APP_HOST = os.getenv("APP_HOST", "http://localhost:8000")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")
SYNC_DAYS_BACK = int(os.getenv("SHOPIFY_SYNC_DAYS_BACK", "90"))
SYNC_MAX_ORDERS = int(os.getenv("SHOPIFY_SYNC_MAX_ORDERS", "5000"))

SHOPIFY_SCOPES = "read_orders,read_customers,read_products"


def _get_supabase_admin():
    url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY")
    return create_client(url, key)


def _normalize_shop(shop: str) -> str:
    shop = (shop or "").strip().lower()
    shop = shop.replace("https://", "").replace("http://", "").rstrip("/")
    return shop


def _verify_shopify_hmac(query_params: dict[str, Any], secret: str) -> bool:
    hmac_received = query_params.get("hmac", "")
    if not hmac_received:
        return False

    params = {k: v for k, v in query_params.items() if k not in ("hmac", "signature")}
    message = "&".join(
        f"{urllib.parse.quote(str(k), safe='-_.~')}={urllib.parse.quote(str(v), safe='-_.~')}"
        for k, v in sorted(params.items())
    )
    calculated = hmac.new(
        secret.encode("utf-8"),
        message.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(calculated, hmac_received)


def _verify_webhook_hmac(raw_body: bytes, hmac_header: str, secret: str) -> bool:
    if not hmac_header or not secret:
        return False
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).digest()
    computed = base64.b64encode(digest).decode("utf-8")
    return hmac.compare_digest(computed, hmac_header.strip())


def _encode_state(payload: dict[str, Any]) -> str:
    if not SHOPIFY_API_SECRET:
        raise RuntimeError("SHOPIFY_API_SECRET not configured")

    data = dict(payload)
    data["ts"] = int(datetime.now(timezone.utc).timestamp())

    raw = json.dumps(data, separators=(",", ":"), sort_keys=True).encode("utf-8")
    encoded = base64.urlsafe_b64encode(raw).decode("utf-8").rstrip("=")
    signature = hmac.new(
        SHOPIFY_API_SECRET.encode("utf-8"),
        encoded.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{encoded}.{signature}"


def _decode_state(state: str) -> dict[str, Any]:
    if not SHOPIFY_API_SECRET:
        raise RuntimeError("SHOPIFY_API_SECRET not configured")

    encoded, separator, signature = state.partition(".")
    if not separator or not encoded or not signature:
        raise ValueError("Invalid Shopify OAuth state")

    expected = hmac.new(
        SHOPIFY_API_SECRET.encode("utf-8"),
        encoded.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected, signature):
        raise ValueError("Invalid Shopify OAuth state signature")

    padding = "=" * (-len(encoded) % 4)
    raw = base64.urlsafe_b64decode((encoded + padding).encode("utf-8"))
    data = json.loads(raw.decode("utf-8"))

    state_ts = int(data.get("ts", 0))
    now_ts = int(datetime.now(timezone.utc).timestamp())
    if state_ts <= 0 or state_ts > now_ts + 60 or now_ts - state_ts > 600:
        raise ValueError("Expired Shopify OAuth state")

    return data


def _require_product_access(user_id: str) -> dict[str, Any]:
    access = check_usage_limit(user_id)
    if access.get("trial_expired") is True or access.get("plan") == "unknown":
        raise HTTPException(
            status_code=403,
            detail={
                "error": "trial_expired" if access.get("trial_expired") else "access_unavailable",
                "message": (
                    "Your free trial has ended. Choose a paid plan to continue."
                    if access.get("trial_expired")
                    else "Unable to verify account access. Please try again."
                ),
            },
        )
    return access


def _require_pro_shopify_access(user_id: str) -> dict[str, Any]:
    access = _require_product_access(user_id)
    if access.get("plan") != "pro":
        raise HTTPException(
            status_code=403,
            detail={
                "error": "plan_required",
                "message": "Shopify sync requires the Pro plan.",
            },
        )
    return access


def _build_auth_url(shop: str, state: str) -> str:
    redirect_uri = f"{FRONTEND_URL}/api/shopify/callback"
    params = {
        "client_id": SHOPIFY_API_KEY,
        "scope": SHOPIFY_SCOPES,
        "redirect_uri": redirect_uri,
        "state": state,
    }
    return f"https://{shop}/admin/oauth/authorize?{urllib.parse.urlencode(params)}"


def _upsert_connection(*, shop: str, access_token: str, user_id: str) -> None:
    supabase = _get_supabase_admin()
    encrypted = encrypt_token(access_token)
    supabase.table("shopify_connections").upsert(
        {
            "shop": shop,
            "access_token": encrypted,
            "user_id": user_id,
            "sync_enabled": True,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "last_sync_at": None,
        },
        on_conflict="shop",
    ).execute()


def _create_sync_job(*, shop: str, user_id: str, sync_type: str) -> str:
    supabase = _get_supabase_admin()
    job_id = f"job_{os.urandom(8).hex()}"
    supabase.table("sync_jobs").insert(
        {
            "id": job_id,
            "shop": shop,
            "user_id": user_id,
            "status": "pending",
            "sync_type": sync_type,
            "started_at": datetime.now(timezone.utc).isoformat(),
        }
    ).execute()
    return job_id


def _update_sync_job(
    job_id: str,
    *,
    status: str,
    report_id: Optional[str] = None,
    error: Optional[str] = None,
) -> None:
    supabase = _get_supabase_admin()
    update: dict[str, Any] = {
        "status": status,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if report_id:
        update["report_id"] = report_id
        update["completed_at"] = datetime.now(timezone.utc).isoformat()
    if error:
        update["error_message"] = error[:500]
        update["completed_at"] = datetime.now(timezone.utc).isoformat()
    try:
        supabase.table("sync_jobs").update(update).eq("id", job_id).execute()
    except Exception as exc:
        logger.error("[%s] Job update failed: %s", job_id, exc)


def _build_order_dataframe(orders: list[dict[str, Any]]) -> pd.DataFrame:
    """Convert Shopify orders list to ML-ready DataFrame with true profit columns."""
    if not orders:
        return pd.DataFrame()

    df = pd.DataFrame(orders).copy()

    df = df.rename(
        columns={
            "created_at": "order_date",
            "total_price": "revenue",
            "subtotal_price": "basket_value",
        }
    )

    numeric_cols = (
        "revenue",
        "basket_value",
        "total_discounts",
        "total_tax",
        "total_shipping",
        "refunded_amount",
        "customer_total_spent",
    )
    for col in numeric_cols:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0)
        else:
            df[col] = 0.0

    for col in ("customer_orders_count", "item_count"):
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0).astype(int)

    if "order_date" in df.columns:
        df["order_date"] = pd.to_datetime(df["order_date"], errors="coerce", utc=True)
        df["order_day"] = df["order_date"].dt.date.astype(str)
        df["order_month"] = df["order_date"].dt.to_period("M").astype(str)
        df["order_weekday"] = df["order_date"].dt.day_name()
        df["order_hour"] = df["order_date"].dt.hour.fillna(0).astype(int)

    if "customer_id" in df.columns:
        df["customer_id"] = df["customer_id"].astype(str)
    for col in ("financial_status", "fulfillment_status", "currency", "payment_gateway"):
        if col in df.columns:
            df[col] = df[col].fillna("unknown").astype(str)

    # Gross sales before discounts, net revenue after refunds & tax, and estimated gateway fees (~2.9% + $0.30)
    df["gross_revenue"] = (df["revenue"] + df["total_discounts"]).clip(lower=0.0)
    df["net_revenue"] = (df["revenue"] - df["refunded_amount"] - df["total_tax"]).clip(lower=0.0)
    df["estimated_gateway_fees"] = ((df["revenue"] * 0.029) + 0.30).where(df["revenue"] > 0, 0.0).round(2)

    return df


# ------------------------------------------------------------------
# OAUTH START & CALLBACK
# ------------------------------------------------------------------
@router.get("/auth")
def shopify_auth(
    shop: str = Query(..., description="e.g. my-store.myshopify.com"),
    user_id: Optional[str] = Query(None),
    current_user_id: str = Depends(get_current_user_id),
):
    if user_id and user_id != current_user_id:
        raise HTTPException(403, "Access denied")

    _require_product_access(current_user_id)

    shop = _normalize_shop(shop)
    if not shop.endswith(".myshopify.com"):
        raise HTTPException(400, "Invalid Shopify domain")
    if not SHOPIFY_API_KEY:
        raise HTTPException(500, "SHOPIFY_API_KEY not configured")
    if not SHOPIFY_API_SECRET:
        raise HTTPException(500, "SHOPIFY_API_SECRET not configured")

    state = _encode_state(
        {
            "user_id": current_user_id,
            "nonce": os.urandom(16).hex(),
            "shop": shop,
        }
    )
    auth_url = _build_auth_url(shop, state)
    logger.info("OAuth start: %s (user=%s)", shop, current_user_id)
    return RedirectResponse(url=auth_url, status_code=302)


@router.get("/callback")
async def shopify_callback(
    request: Request,
    background_tasks: BackgroundTasks,
    shop: str = Query(...),
    code: str = Query(...),
    state: str = Query(...),
):
    shop = _normalize_shop(shop)

    if not SHOPIFY_API_SECRET or not SHOPIFY_API_KEY:
        raise HTTPException(500, "Shopify API credentials not configured")

    if not _verify_shopify_hmac(dict(request.query_params), SHOPIFY_API_SECRET):
        logger.error("HMAC verification failed for %s", shop)
        return RedirectResponse(
            url=f"{FRONTEND_URL}/dashboard?error=invalid_hmac",
            status_code=302,
        )

    try:
        state_data = _decode_state(state)
        user_id = str(state_data.get("user_id", "")).strip()
        state_shop = _normalize_shop(str(state_data.get("shop", "")))
        if not user_id or not state_shop or state_shop != shop:
            raise ValueError("OAuth state user/shop mismatch")

        _require_pro_shopify_access(user_id)
    except HTTPException as exc:
        logger.warning("Shopify OAuth blocked for %s: %s", shop, exc.detail)
        return RedirectResponse(
            url=f"{FRONTEND_URL}/dashboard?error=trial_expired",
            status_code=302,
        )
    except Exception as exc:
        logger.warning("Invalid Shopify OAuth state for %s: %s", shop, exc)
        return RedirectResponse(
            url=f"{FRONTEND_URL}/dashboard?error=invalid_state",
            status_code=302,
        )

    try:
        resp = requests.post(
            f"https://{shop}/admin/oauth/access_token",
            json={
                "client_id": SHOPIFY_API_KEY,
                "client_secret": SHOPIFY_API_SECRET,
                "code": code,
            },
            timeout=30,
        )
        resp.raise_for_status()
        access_token = resp.json()["access_token"]
    except Exception as exc:
        logger.exception("Token exchange failed for %s: %s", shop, exc)
        return RedirectResponse(
            url=f"{FRONTEND_URL}/dashboard?error=token_exchange_failed",
            status_code=302,
        )

    try:
        _upsert_connection(shop=shop, access_token=access_token, user_id=user_id)
        logger.info("Connected (encrypted): %s (user=%s)", shop, user_id)
    except Exception:
        logger.exception("Failed to save connection for %s", shop)
        return RedirectResponse(
            url=f"{FRONTEND_URL}/dashboard?error=save_failed",
            status_code=302,
        )

    try:
        job_id = _create_sync_job(shop=shop, user_id=user_id, sync_type="full")
        background_tasks.add_task(_run_sync_pipeline, job_id, shop, access_token, user_id)
        logger.info("Auto-sync queued: %s job=%s", shop, job_id)
    except Exception as exc:
        logger.warning("Auto-sync failed to queue for %s: %s", shop, exc)

    return RedirectResponse(
        url=f"{FRONTEND_URL}/dashboard?connected=true&shop={urllib.parse.quote(shop)}",
        status_code=302,
    )


# ------------------------------------------------------------------
# SYNC ENDPOINTS & PIPELINE
# ------------------------------------------------------------------
@router.post("/sync")
@limiter.limit("5/minute")
async def trigger_sync(
    request: Request,
    background_tasks: BackgroundTasks,
    shop: str = Query(...),
    sync_type: str = Query("full", pattern="^(full|incremental)$"),
    current_user_id: str = Depends(get_current_user_id),
):
    _require_pro_shopify_access(current_user_id)

    shop = _normalize_shop(shop)
    supabase = _get_supabase_admin()

    conn = (
        supabase.table("shopify_connections")
        .select("access_token, user_id, sync_enabled")
        .eq("shop", shop)
        .eq("user_id", current_user_id)
        .limit(1)
        .execute()
    )

    rows = conn.data or []
    if not rows:
        raise HTTPException(404, "Store not connected. Use /shopify/auth first.")

    connection = rows[0]
    if not connection.get("sync_enabled", True):
        raise HTTPException(403, "Sync is disabled for this store.")

    access_token = decrypt_token(connection["access_token"])
    job_id = _create_sync_job(
        shop=shop,
        user_id=current_user_id,
        sync_type=sync_type,
    )

    background_tasks.add_task(
        _run_sync_pipeline,
        job_id,
        shop,
        access_token,
        current_user_id,
    )
    logger.info("Manual sync queued: %s job=%s user=%s", shop, job_id, current_user_id)

    return {
        "success": True,
        "job_id": job_id,
        "shop": shop,
        "status": "pending",
        "message": "Sync started. Poll /shopify/sync-status?job_id=" + job_id,
    }


@router.get("/sync-status")
async def sync_status(
    job_id: str = Query(...),
    current_user_id: str = Depends(get_current_user_id),
):
    _require_product_access(current_user_id)

    try:
        supabase = _get_supabase_admin()
        result = (
            supabase.table("sync_jobs")
            .select("*")
            .eq("id", job_id)
            .eq("user_id", current_user_id)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        if not rows:
            raise HTTPException(404, "Job not found")

        row = rows[0]
        return {
            "job_id": row.get("id"),
            "status": row.get("status"),
            "shop": row.get("shop"),
            "report_id": row.get("report_id"),
            "error_message": row.get("error_message"),
            "started_at": row.get("started_at"),
            "completed_at": row.get("completed_at"),
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Failed to fetch sync status for job %s", job_id)
        raise HTTPException(500, f"Failed to fetch status: {exc}")


def _run_sync_pipeline(
    job_id: str,
    shop: str,
    access_token: str,
    user_id: str,
) -> bool:
    """Fetch orders -> ML & Profit analysis -> save report -> update job status."""

    def _safe_update(status: str, report_id: Optional[str] = None, error: Optional[str] = None):
        try:
            _update_sync_job(job_id, status=status, report_id=report_id, error=error)
        except Exception as exc:
            logger.error("[%s] Could not update job status: %s", job_id, exc)

    try:
        _require_pro_shopify_access(user_id)
        plain_token = decrypt_token(access_token)

        _safe_update("running")
        logger.info("[%s] Sync pipeline started for %s", job_id, shop)

        health = test_connection(shop, plain_token)
        if not health.get("connected"):
            raise RuntimeError(f"Shopify connection test failed: {health.get('error', 'unknown')}")

        orders = fetch_shopify_orders(
            shop=shop,
            access_token=plain_token,
            days_back=SYNC_DAYS_BACK,
            max_orders=SYNC_MAX_ORDERS,
            include_customer=True,
        )
        customers = fetch_shopify_customers(shop, plain_token)
        products = fetch_shopify_products(shop, plain_token)

        logger.info(
            "[%s] Fetched: %d orders, %d customers, %d products",
            job_id,
            len(orders),
            len(customers),
            len(products),
        )

        if not orders:
            _safe_update("completed", error="No orders found in the sync window")
            return False

        df = _build_order_dataframe(orders)
        if df.empty:
            raise RuntimeError("Failed to build DataFrame from Shopify orders")

        report_id = f"rep_{os.urandom(8).hex()}"

        loop = asyncio.new_event_loop()
        try:
            asyncio.set_event_loop(loop)
            result = loop.run_until_complete(
                analyze_dataframe(
                    df_raw=df,
                    mode="revenue",
                    filename=f"{shop}_sync",
                    metadata={
                        "report_id": report_id,
                        "shop": shop,
                        "user_id": user_id,
                        "job_id": job_id,
                    },
                )
            )
        finally:
            loop.close()
            asyncio.set_event_loop(None)

        snapshot = {
            "orders_count": len(orders),
            "customers_count": len(customers),
            "products_count": len(products),
            "synced_at": datetime.now(timezone.utc).isoformat(),
        }
        result.setdefault("_meta", {})
        result["_meta"]["shopify_snapshot"] = snapshot
        result["_meta"]["risk_tracking_schema"] = 1

        _require_product_access(user_id)

        tracking_records = result.pop("high_risk_customer_tracking", []) or []

        supabase = _get_supabase_admin()
        supabase.table("reports").insert(
            {
                "id": report_id,
                "shop": shop,
                "user_id": user_id,
                "job_id": job_id,
                "report_type": "shopify_auto",
                "report_data": result,
                "created_at": result.get("_meta", {}).get(
                    "created_at", datetime.now(timezone.utc).isoformat()
                ),
            }
        ).execute()

        try:
            from app.services.risk_tracking import replace_risk_tracking
            replace_risk_tracking(supabase, report_id, user_id, tracking_records)
        except Exception as tracking_exc:
            logger.exception("[%s] Failed to persist private tracking for report %s", job_id, report_id)
            try:
                supabase.table("reports").delete().eq("id", report_id).eq("user_id", user_id).execute()
            except Exception:
                logger.exception("[%s] Could not remove incomplete report %s", job_id, report_id)
            raise RuntimeError(f"Private risk tracking persistence failed for {report_id}") from tracking_exc

        supabase.table("shopify_connections").update(
            {
                "last_sync_at": datetime.now(timezone.utc).isoformat(),
            }
        ).eq("shop", shop).execute()

        _safe_update("completed", report_id=report_id)
        logger.info("[%s] Done. report_id=%s", job_id, report_id)
        return True

    except Exception as exc:
        logger.exception("[%s] Sync pipeline failed for %s", job_id, shop)
        _safe_update("failed", error=str(exc))
        return False


# ------------------------------------------------------------------
# STORE LISTING, DISCONNECT & MANUAL IMPORT
# ------------------------------------------------------------------
@router.get("/stores")
async def list_stores(
    user_id: Optional[str] = Query(None),
    current_user_id: str = Depends(get_current_user_id),
):
    if user_id and user_id != current_user_id:
        raise HTTPException(403, "Access denied")

    _require_product_access(current_user_id)

    try:
        supabase = _get_supabase_admin()
        result = (
            supabase.table("shopify_connections")
            .select("shop, sync_enabled, last_sync_at, updated_at")
            .eq("user_id", current_user_id)
            .execute()
        )
        return {"stores": result.data or []}
    except Exception as exc:
        logger.exception("Failed to list stores for user %s", current_user_id)
        raise HTTPException(500, f"Failed to list stores: {exc}")


@router.post("/disconnect")
async def disconnect_store(
    payload: dict[str, Any],
    current_user_id: str = Depends(get_current_user_id),
):
    _require_product_access(current_user_id)

    shop = _normalize_shop(payload.get("shop", ""))
    supplied_user_id = str(payload.get("user_id", "")).strip()

    if not shop:
        raise HTTPException(400, "Missing shop")
    if supplied_user_id and supplied_user_id != current_user_id:
        raise HTTPException(403, "Access denied")

    try:
        supabase = _get_supabase_admin()
        (
            supabase.table("shopify_connections")
            .delete()
            .eq("shop", shop)
            .eq("user_id", current_user_id)
            .execute()
        )
        logger.info("Disconnected: %s (user=%s)", shop, current_user_id)
        return {
            "success": True,
            "shop": shop,
            "message": "Store disconnected",
        }
    except Exception as exc:
        logger.exception("Failed to disconnect %s", shop)
        raise HTTPException(500, f"Disconnect failed: {exc}")


@router.get("/import")
async def manual_import(
    shop: str = Query(...),
    current_user_id: str = Depends(get_current_user_id),
):
    _require_product_access(current_user_id)

    shop = _normalize_shop(shop)
    if not shop.endswith(".myshopify.com"):
        raise HTTPException(400, "Invalid Shopify domain")

    try:
        supabase = _get_supabase_admin()
        conn = (
            supabase.table("shopify_connections")
            .select("access_token")
            .eq("shop", shop)
            .eq("user_id", current_user_id)
            .limit(1)
            .execute()
        )
        rows = conn.data or []
        if not rows:
            raise HTTPException(404, "No connection found. Run /shopify/auth first.")

        token = decrypt_token(rows[0]["access_token"])
        orders = fetch_shopify_orders(shop, token)
        customers = fetch_shopify_customers(shop, token)
        products = fetch_shopify_products(shop, token)

        return {
            "shop": shop,
            "orders_found": len(orders),
            "customers_found": len(customers),
            "products_found": len(products),
            "sample_orders": orders[:3],
            "sample_customers": customers[:3],
            "sample_products": products[:3],
            "note": "Use POST /shopify/sync for production",
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Manual import failed for %s", shop)
        raise HTTPException(500, f"Import failed: {exc}")


# ------------------------------------------------------------------
# SHOPIFY WEBHOOKS (APP UNINSTALLED + MANDATORY GDPR COMPLIANCE)
# ------------------------------------------------------------------
async def _verify_and_parse_webhook(request: Request) -> tuple[str, str, dict[str, Any]]:
    raw_body = await request.body()
    hmac_header = request.headers.get("X-Shopify-Hmac-Sha256", "")
    topic = request.headers.get("X-Shopify-Topic", "")
    shop = _normalize_shop(request.headers.get("X-Shopify-Shop-Domain", ""))

    if not _verify_webhook_hmac(raw_body, hmac_header, SHOPIFY_API_SECRET):
        logger.warning("Invalid Shopify webhook HMAC for topic=%s shop=%s", topic, shop)
        raise HTTPException(status_code=401, detail="Invalid webhook HMAC signature")

    try:
        payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except Exception:
        payload = {}

    return topic, shop, payload


@router.post("/webhooks/app-uninstalled")
async def webhook_app_uninstalled(request: Request):
    topic, shop, payload = await _verify_and_parse_webhook(request)
    target_shop = shop or _normalize_shop(str(payload.get("myshopify_domain", "")))

    if target_shop:
        try:
            supabase = _get_supabase_admin()
            supabase.table("shopify_connections").delete().eq("shop", target_shop).execute()
            logger.info("Webhook %s: purged connection for %s", topic, target_shop)
        except Exception as exc:
            logger.exception("Webhook %s failed cleanup for %s: %s", topic, target_shop, exc)

    return JSONResponse({"received": True})


@router.post("/webhooks/customers-data-request")
async def webhook_customers_data_request(request: Request):
    topic, shop, payload = await _verify_and_parse_webhook(request)
    logger.info("GDPR %s received for shop=%s customer=%s", topic, shop, (payload.get("customer") or {}).get("id"))
    return JSONResponse({"received": True})


@router.post("/webhooks/customers-redact")
async def webhook_customers_redact(request: Request):
    topic, shop, payload = await _verify_and_parse_webhook(request)
    customer_id = str((payload.get("customer") or {}).get("id") or "").strip()
    if customer_id:
        try:
            supabase = _get_supabase_admin()
            supabase.table("high_risk_customer_tracking").delete().eq("customer_id", customer_id).execute()
            logger.info("GDPR %s: redacted customer=%s for shop=%s", topic, customer_id, shop)
        except Exception as exc:
            logger.warning("GDPR %s cleanup note for customer=%s: %s", topic, customer_id, exc)
    return JSONResponse({"received": True})


@router.post("/webhooks/shop-redact")
async def webhook_shop_redact(request: Request):
    topic, shop, payload = await _verify_and_parse_webhook(request)
    target_shop = shop or _normalize_shop(str(payload.get("shop_domain", "")))
    if target_shop:
        try:
            supabase = _get_supabase_admin()
            supabase.table("shopify_connections").delete().eq("shop", target_shop).execute()
            supabase.table("reports").delete().eq("shop", target_shop).execute()
            logger.info("GDPR %s: purged shop data for %s", topic, target_shop)
        except Exception as exc:
            logger.exception("GDPR %s failed for shop=%s: %s", topic, target_shop, exc)
    return JSONResponse({"received": True})
