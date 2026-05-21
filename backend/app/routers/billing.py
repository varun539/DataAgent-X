"""
backend/app/routers/billing.py
Stripe billing — checkout, webhook, usage limits

FIX: All os.getenv() calls moved INSIDE functions so they run
at request time (after load_dotenv() has already executed in main.py).
Module-level os.getenv() runs at import time before dotenv loads = empty strings.
"""
from __future__ import annotations

import logging
import os
from typing import Any

import stripe
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from supabase import create_client

logger = logging.getLogger("dataagentx.billing")
router = APIRouter()

# ── Plan definitions (no os.getenv here — moved inside functions) ──
PLAN_CONFIG = {
    "starter": {"analyses_limit": 10,     "name": "Starter", "amount": 29},
    "pro":     {"analyses_limit": 999999, "name": "Pro",     "amount": 49},
}


def _get_stripe_key() -> str:
    """Read fresh from env every time — never cached at import."""
    key = os.getenv("STRIPE_SECRET_KEY", "")
    if not key:
        raise HTTPException(500, "STRIPE_SECRET_KEY not configured")
    return key


def _get_price_id(plan: str) -> str:
    """Read price ID fresh from env — never cached at import."""
    env_key = f"STRIPE_{plan.upper()}_PRICE_ID"
    price_id = os.getenv(env_key, "")
    if not price_id:
        raise HTTPException(500, f"{env_key} not configured in .env")
    return price_id


def _supabase():
    url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError("Missing Supabase credentials")
    return create_client(url, key)


# ─────────────────────────────────────────────
# CHECK USAGE — called from analyze.py
# ─────────────────────────────────────────────

def check_usage_limit(user_id: str) -> dict[str, Any]:
    try:
        sb   = _supabase()
        resp = sb.table("usage").select("*").eq("user_id", user_id).limit(1).execute()
        rows = resp.data or []

        if not rows:
            sb.table("usage").insert({
                "user_id":        user_id,
                "plan":           "free",
                "analyses_used":  0,
                "analyses_limit": 3,
            }).execute()
            return {"allowed": True, "plan": "free", "used": 0, "limit": 3}

        row   = rows[0]
        used  = row.get("analyses_used", 0)
        limit = row.get("analyses_limit", 3)
        return {
            "allowed": used < limit,
            "plan":    row.get("plan", "free"),
            "used":    used,
            "limit":   limit,
        }
    except Exception as exc:
        logger.warning("Usage check failed: %s — allowing request", exc)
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
# CREATE CHECKOUT SESSION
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
        raise HTTPException(400, f"Invalid plan '{plan}'. Choose: starter, pro")

    # FIX: read keys at request time, not import time
    stripe.api_key = _get_stripe_key()
    price_id       = _get_price_id(plan)
    frontend_url   = os.getenv("FRONTEND_URL", "http://localhost:3000")

    try:
        params: dict[str, Any] = {
            "mode":                 "subscription",
            "payment_method_types": ["card"],
            "line_items":           [{"price": price_id, "quantity": 1}],
            "success_url":          f"{frontend_url}/dashboard?upgraded=true&plan={plan}",
            "cancel_url":           f"{frontend_url}/dashboard?upgrade_cancelled=true",
            "metadata":             {"user_id": user_id, "plan": plan},
            "subscription_data":    {"metadata": {"user_id": user_id, "plan": plan}},
        }
        if email:
            params["customer_email"] = email

        session = stripe.checkout.Session.create(**params)
        logger.info("Checkout created: user=%s plan=%s url=%s", user_id, plan, session.url)
        return {"url": session.url}

    except stripe.error.StripeError as exc:
        logger.exception("Stripe checkout failed")
        raise HTTPException(500, f"Stripe error: {getattr(exc, 'user_message', None) or str(exc)}")


# ─────────────────────────────────────────────
# STRIPE WEBHOOK
# ─────────────────────────────────────────────

@router.post("/webhook")
async def stripe_webhook(request: Request):
    stripe.api_key     = os.getenv("STRIPE_SECRET_KEY", "")
    webhook_secret     = os.getenv("STRIPE_WEBHOOK_SECRET", "")
    payload            = await request.body()
    sig_header         = request.headers.get("stripe-signature", "")

    if not webhook_secret:
        logger.warning("STRIPE_WEBHOOK_SECRET not set — skipping verification")
        try:
            import json
            event = stripe.Event.construct_from(
                stripe.util.convert_to_stripe_object(json.loads(payload)),
                stripe.api_key,
            )
        except Exception:
            raise HTTPException(400, "Invalid payload")
    else:
        try:
            event = stripe.Webhook.construct_event(payload, sig_header, webhook_secret)
        except stripe.error.SignatureVerificationError:
            raise HTTPException(400, "Invalid Stripe signature")

    sb = _supabase()

    if event["type"] == "checkout.session.completed":
        session = event["data"]["object"]
        meta    = session.get("metadata") or {}
        user_id = meta.get("user_id")
        plan    = meta.get("plan", "starter")

        if user_id and plan in PLAN_CONFIG:
            limit = PLAN_CONFIG[plan]["analyses_limit"]
            try:
                sb.table("usage").upsert({
                    "user_id":                user_id,
                    "plan":                   plan,
                    "analyses_used":          0,
                    "analyses_limit":         limit,
                    "stripe_customer_id":     session.get("customer"),
                    "stripe_subscription_id": session.get("subscription"),
                }, on_conflict="user_id").execute()
                logger.info("Upgraded: user=%s plan=%s", user_id, plan)
            except Exception:
                logger.exception("Failed to upgrade user %s", user_id)

    elif event["type"] == "customer.subscription.deleted":
        sub     = event["data"]["object"]
        meta    = sub.get("metadata") or {}
        user_id = meta.get("user_id")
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
# GET USAGE
# ─────────────────────────────────────────────

@router.get("/usage/{user_id}")
async def get_usage(user_id: str):
    try:
        sb   = _supabase()
        resp = sb.table("usage").select("*").eq("user_id", user_id).limit(1).execute()
        rows = resp.data or []
        if not rows:
            return {"plan": "free", "analyses_used": 0, "analyses_limit": 3, "can_analyze": True}
        row = rows[0]
        used  = row.get("analyses_used", 0)
        limit = row.get("analyses_limit", 3)
        return {
            "plan":          row.get("plan", "free"),
            "analyses_used": used,
            "analyses_limit":limit,
            "can_analyze":   used < limit,
        }
    except Exception as exc:
        logger.exception("Failed to get usage for %s", user_id)
        raise HTTPException(500, "Failed to get usage")