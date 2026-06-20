"""
app/routers/billing.py
Lemon Squeezy billing — checkout, webhook, usage limits

7-Day Free Trial:
- Every new user gets 7 days of full Pro access
- NO credit card required
- Day 5 → "Trial ending in 2 days" email
- Day 7 → locked to free tier
- User pays → Starter/Pro unlocked permanently
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
from datetime import datetime, timezone, timedelta
from typing import Any
import math
import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from supabase import create_client

logger = logging.getLogger("dataagentx.billing")
router = APIRouter()

TRIAL_DAYS = 7  # Free trial duration

PLAN_CONFIG = {
    "starter": {
        "analyses_limit": 10,
        "name":           "Starter",
        "amount":         29,
        "variant_id":     os.getenv("LEMONSQUEEZY_STARTER_ID", ""),
    },
    "pro": {
        "analyses_limit": 999999,
        "name":           "Pro",
        "amount":         49,
        "variant_id":     os.getenv("LEMONSQUEEZY_PRO_ID", ""),
    },
}


def _get_ls_api_key() -> str:
    key = os.getenv("LEMONSQUEEZY_API_KEY", "")
    if not key:
        raise HTTPException(500, "LEMONSQUEEZY_API_KEY not configured")
    return key


def _get_store_id() -> str:
    sid = os.getenv("LEMONSQUEEZY_STORE_ID", "")
    if not sid:
        raise HTTPException(500, "LEMONSQUEEZY_STORE_ID not configured")
    return sid


def _supabase():
    url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError("Missing Supabase credentials")
    return create_client(url, key)


@router.post("/init-user")
async def init_user(request: Request):
    body = await request.json()
    user_id = body.get("user_id")
    if not user_id:
        raise HTTPException(status_code=400, detail="user_id required")

    supabase = _supabase()
    existing = supabase.table("usage").select("user_id").eq("user_id", user_id).limit(1).execute()
    if existing.data:
        return {"success": True, "already_exists": True}

    now = datetime.now(timezone.utc).isoformat()
    supabase.table("usage").insert({
        "user_id": user_id,
        "plan": "trial",
        "analyses_used": 0,
        "analyses_limit": 999999,
        "trial_start": now,
        "created_at": now,
    }).execute()
    logger.info("✅ Initialized usage row for new user: %s", user_id)
    return {"success": True, "already_exists": False}




def _is_in_trial(created_at: str | None) -> bool:
    """Check if user is within 7-day trial period."""
    if not created_at:
        return False
    try:
        if isinstance(created_at, str):
            # Handle various datetime formats
            created_at = created_at.replace("Z", "+00:00")
            signup_date = datetime.fromisoformat(created_at)
        else:
            signup_date = created_at

        if signup_date.tzinfo is None:
            signup_date = signup_date.replace(tzinfo=timezone.utc)

        trial_end = signup_date + timedelta(days=TRIAL_DAYS)
        now       = datetime.now(timezone.utc)
        return now < trial_end
    except Exception as exc:
        logger.warning("Trial check failed: %s", exc)
        return False


def _get_trial_days_left(created_at: str | None) -> int:
    """Get how many days left in trial."""
    if not created_at:
        return 0
    try:
        if isinstance(created_at, str):
            created_at = created_at.replace("Z", "+00:00")
            signup_date = datetime.fromisoformat(created_at)
        else:
            signup_date = created_at

        if signup_date.tzinfo is None:
            signup_date = signup_date.replace(tzinfo=timezone.utc)

        trial_end = signup_date + timedelta(days=TRIAL_DAYS)

        now  = datetime.now(timezone.utc)
        remaining_seconds = (trial_end - now).total_seconds()
        remaining = math.ceil(remaining_seconds / 86400)
        return max(0, remaining)

    except Exception:
        return 0


# ─────────────────────────────────────────────
# CHECK USAGE (with trial logic)
# ─────────────────────────────────────────────

def check_usage_limit(user_id: str) -> dict[str, Any]:
    """
    Check if user can run analysis.
    
    Trial logic:
    - New user (< 7 days) → full Pro access, no card needed
    - Trial expired + free plan → limited to 3 analyses
    - Paid plan → plan limits apply
    """
    try:
        sb   = _supabase()
        resp = sb.table("usage").select("*").eq("user_id", user_id).limit(1).execute()
        rows = resp.data or []

        # ── New user — create usage row + start trial ──
        if not rows:
            now = datetime.now(timezone.utc).isoformat()
            sb.table("usage").insert({
                "user_id":        user_id,
                "plan":           "free",
                "analyses_used":  0,
                "analyses_limit": 3,
                "created_at":     now,
                "trial_start":    now,
            }).execute()

            # New user = in trial = full Pro access
            return {
                "allowed":       True,
                "plan":          "trial",
                "used":          0,
                "limit":         999999,
                "trial":         True,
                "trial_days_left": TRIAL_DAYS,
                "message":       f"🎉 You have {TRIAL_DAYS} days of free Pro access!",
            }

        row  = rows[0]
        plan = row.get("plan", "free")
        used = row.get("analyses_used", 0)

        # ── Check if user is in trial ──
        # Use trial_start if available, else created_at
        trial_start = row.get("trial_start") or row.get("created_at")
        in_trial    = _is_in_trial(trial_start)
        days_left   = _get_trial_days_left(trial_start)

        # Already on paid plan → ignore trial
        if plan in ("starter", "pro"):
            limit = PLAN_CONFIG[plan]["analyses_limit"]
            return {
                "allowed":       used < limit,
                "plan":          plan,
                "used":          used,
                "limit":         limit,
                "trial":         False,
                "trial_days_left": 0,
            }

        # Free plan but in trial → give full Pro access
        if in_trial:
            return {
                "allowed":       True,
                "plan":          "trial",
                "used":          used,
                "limit":         999999,
                "trial":         True,
                "trial_days_left": days_left,
                "message": (
                    f"🎉 {days_left} days left in your free trial!"
                    if days_left > 1
                    else "⏰ Last day of your free trial!"
                ),
            }

        # Trial expired + free plan → limited
        limit = row.get("analyses_limit", 3)
        return {
            "allowed":       used < limit,
            "plan":          "free",
            "used":          used,
            "limit":         limit,
            "trial":         False,
            "trial_days_left": 0,
            "trial_expired": True,
        }

    except Exception as exc:
        logger.warning("Usage check failed: %s — allowing", exc)
        return {"allowed": True, "plan": "unknown", "used": 0, "limit": 999}


def increment_usage(user_id: str) -> None:
    try:
        sb   = _supabase()
        resp = sb.table("usage").select("analyses_used").eq("user_id", user_id).limit(1).execute()
        rows = resp.data or []
        if rows:
            current = rows[0].get("analyses_used", 0)
            sb.table("usage").update(
                {"analyses_used": current + 1}
            ).eq("user_id", user_id).execute()
    except Exception as exc:
        logger.warning("Usage increment failed: %s", exc)


# ─────────────────────────────────────────────
# CREATE CHECKOUT
# ─────────────────────────────────────────────

@router.post("/create-checkout")
async def create_checkout(request: Request):
    """
    Body: { user_id: str, plan: "starter" | "pro", email?: str }
    Returns: { url: str }
    """
    body    = await request.json()
    user_id = str(body.get("user_id", ""))
    plan    = str(body.get("plan", "starter"))
    email   = str(body.get("email", ""))

    if not user_id:
        raise HTTPException(400, "user_id required")
    if plan not in PLAN_CONFIG:
        raise HTTPException(400, f"Invalid plan: {plan}")

    api_key      = _get_ls_api_key()
    store_id     = _get_store_id()
    variant_id   = os.getenv(
        f"LEMONSQUEEZY_{'STARTER' if plan == 'starter' else 'PRO'}_ID", ""
    )
    frontend_url = os.getenv("FRONTEND_URL", "https://dataagentx.app")

    if not variant_id:
        raise HTTPException(500, f"LEMONSQUEEZY_{plan.upper()}_ID not configured")

    payload: dict[str, Any] = {
        "data": {
            "type": "checkouts",
            "attributes": {
                "store_id":   int(store_id),
                "variant_id": int(variant_id),
                "checkout_data": {
                    "custom": {
                        "user_id": user_id,
                        "plan":    plan,
                    }
                },
                "product_options": {
                    "redirect_url": f"{frontend_url}/dashboard?upgraded=true&plan={plan}",
                },
            },
            "relationships": {
                "store":   {"data": {"type": "stores",   "id": store_id}},
                "variant": {"data": {"type": "variants", "id": variant_id}},
            },
        }
    }

    if email:
        payload["data"]["attributes"]["checkout_data"]["email"] = email

    try:
        async with httpx.AsyncClient() as client:
            res = await client.post(
                "https://api.lemonsqueezy.com/v1/checkouts",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Accept":        "application/vnd.api+json",
                    "Content-Type":  "application/vnd.api+json",
                },
                json=payload,
                timeout=30,
            )

        if res.status_code not in (200, 201):
            logger.error("LS checkout failed: %s %s", res.status_code, res.text)
            raise HTTPException(500, f"Checkout creation failed: {res.text}")

        data = res.json()
        url  = data["data"]["attributes"]["url"]
        logger.info("LS checkout created: user=%s plan=%s", user_id, plan)
        return {"url": url}

    except httpx.HTTPError as exc:
        logger.exception("LS API error")
        raise HTTPException(500, f"Lemon Squeezy API error: {exc}")


# ─────────────────────────────────────────────
# WEBHOOK
# ─────────────────────────────────────────────

@router.post("/webhook")
async def lemonsqueezy_webhook(request: Request):
    webhook_secret = os.getenv("LEMONSQUEEZY_WEBHOOK_SECRET", "")
    payload        = await request.body()
    sig_header     = request.headers.get("X-Signature", "")

    # Verify signature
    if webhook_secret:
        calculated = hmac.new(
            webhook_secret.encode("utf-8"),
            payload,
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(calculated, sig_header):
            logger.warning("Invalid LS webhook signature")
            raise HTTPException(400, "Invalid signature")

    try:
        event = json.loads(payload)
    except Exception:
        raise HTTPException(400, "Invalid payload")

    event_name = event.get("meta", {}).get("event_name", "")
    custom     = event.get("meta", {}).get("custom_data", {}) or {}
    user_id    = str(custom.get("user_id", ""))
    plan       = str(custom.get("plan", "starter"))

    logger.info("LS webhook: %s user=%s plan=%s", event_name, user_id, plan)

    sb = _supabase()

    # Payment success → upgrade user to paid plan
    if event_name in (
        "order_created",
        "subscription_created",
        "subscription_payment_success",
        "subscription_updated",
    ):
        if user_id and plan in PLAN_CONFIG:
            limit = PLAN_CONFIG[plan]["analyses_limit"]
            try:
                customer_id = str(
                    event.get("data", {})
                    .get("relationships", {})
                    .get("customer", {})
                    .get("data", {})
                    .get("id", "")
                )

                sb.table("usage").upsert({
                    "user_id":            user_id,
                    "plan":               plan,
                    "analyses_used":      0,
                    "analyses_limit":     limit,
                    "stripe_customer_id": customer_id,
                }, on_conflict="user_id").execute()

                logger.info("✅ Upgraded: user=%s plan=%s", user_id, plan)
            except Exception:
                logger.exception("Failed to upgrade user %s", user_id)

    # Subscription cancelled/expired → downgrade to free
    elif event_name in ("subscription_cancelled", "subscription_expired"):
        if user_id:
            try:
                sb.table("usage").update({
                    "plan":           "free",
                    "analyses_limit": 3,
                    "analyses_used":  0,
                }).eq("user_id", user_id).execute()
                logger.info("Downgraded to free: user=%s", user_id)
            except Exception:
                logger.exception("Failed to downgrade user %s", user_id)

    return JSONResponse({"received": True})


# ─────────────────────────────────────────────
# GET USAGE (with trial info)
# ─────────────────────────────────────────────

@router.get("/usage/{user_id}")
async def get_usage(user_id: str):
    try:
        sb   = _supabase()
        resp = sb.table("usage").select("*").eq("user_id", user_id).limit(1).execute()
        rows = resp.data or []
        if not rows:
            return {
                "plan":            "trial",
                "analyses_used":   0,
                "analyses_limit":  999999,
                "can_analyze":     True,
                "trial":           True,
                "trial_days_left": TRIAL_DAYS,
            }

        row         = rows[0]
        plan        = row.get("plan", "free")
        used        = row.get("analyses_used", 0)
        limit       = row.get("analyses_limit", 3)
        trial_start = row.get("trial_start") or row.get("created_at")
        in_trial    = _is_in_trial(trial_start) and plan not in ("starter", "pro")
        days_left   = _get_trial_days_left(trial_start) if in_trial else 0

        return {
            "plan":            "trial" if in_trial else plan,
            "analyses_used":   used,
            "analyses_limit":  999999 if in_trial else limit,
            "can_analyze":     True if in_trial else used < limit,
            "trial":           in_trial,
            "trial_days_left": days_left,
        }
    except Exception as exc:
        logger.exception("Failed to get usage for %s", user_id)
        raise HTTPException(500, "Failed to get usage")


# ─────────────────────────────────────────────
# TRIAL STATUS (frontend can check this)
# ─────────────────────────────────────────────

@router.get("/trial/{user_id}")
async def get_trial_status(user_id: str):
    """Get trial status for a user."""
    try:
        sb   = _supabase()
        resp = sb.table("usage").select("*").eq("user_id", user_id).limit(1).execute()
        rows = resp.data or []

        if not rows:
            return {
                "in_trial":    True,
                "days_left":   TRIAL_DAYS,
                "plan":        "trial",
                "trial_expired": False,
            }

        row         = rows[0]
        plan        = row.get("plan", "free")
        trial_start = row.get("trial_start") or row.get("created_at")
        in_trial    = _is_in_trial(trial_start) and plan not in ("starter", "pro")
        days_left   = _get_trial_days_left(trial_start)

        return {
            "in_trial":      in_trial,
            "days_left":     days_left if in_trial else 0,
            "plan":          "trial" if in_trial else plan,
            "trial_expired": not in_trial and plan == "free",
        }
    except Exception as exc:
        logger.exception("Trial status failed for %s", user_id)
        raise HTTPException(500, "Failed to get trial status")
