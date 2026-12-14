"""
backend/app/routers/billing.py — Paddle Billing + Usage Quota + First-Party Affiliate Commissions
"""
from __future__ import annotations

import calendar
import hashlib
import hmac
import json
import logging
import math
import os
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from supabase import create_client

from app.core.auth import get_current_user_id, require_admin

logger = logging.getLogger("dataagentx.billing")

router = APIRouter()

TRIAL_DAYS = 7

PLAN_CONFIG = {
    "starter": {
        "analyses_limit": 30,
        "name": "Starter",
        "amount": 29,
        "price_id": os.getenv("PADDLE_STARTER_PRICE_ID", ""),
    },
    "pro": {
        "analyses_limit": 100,
        "name": "Pro",
        "amount": 49,
        "price_id": os.getenv("PADDLE_PRO_PRICE_ID", ""),
    },
}


def _get_paddle_api_key() -> str:
    key = os.getenv("PADDLE_API_KEY", "").strip()
    if not key:
        raise HTTPException(status_code=500, detail="PADDLE_API_KEY not configured")
    return key


def _get_paddle_base_url() -> str:
    env = os.getenv("PADDLE_ENVIRONMENT", "sandbox").strip().lower()
    if env in ("production", "prod", "live"):
        return "https://api.paddle.com"
    if env in ("sandbox", "test"):
        return "https://sandbox-api.paddle.com"
    raise HTTPException(
        status_code=500,
        detail="PADDLE_ENVIRONMENT must be 'sandbox' or 'production'",
    )


def _supabase():
    url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError("Missing Supabase credentials")
    return create_client(url, key)


def _parse_datetime(value: str | datetime | None) -> datetime | None:
    if not value:
        return None
    try:
        if isinstance(value, str):
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        elif isinstance(value, datetime):
            parsed = value
        else:
            return None
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except Exception as exc:
        logger.warning("Datetime parsing failed: %s", exc)
        return None


def _get_auth_created_at(sb, user_id: str) -> datetime | None:
    try:
        response = sb.auth.admin.get_user_by_id(user_id)
        user = getattr(response, "user", None)
        created_at = getattr(user, "created_at", None) if user else None
        return _parse_datetime(created_at)
    except Exception as exc:
        logger.warning("Could not read Auth created_at for user=%s: %s", user_id, exc)
        return None


def _ensure_usage_row(sb, user_id: str) -> tuple[dict[str, Any], bool]:
    existing = (
        sb.table("usage")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    rows = existing.data or []
    if rows:
        return rows[0], False

    now_datetime = datetime.now(timezone.utc)
    trial_start = _get_auth_created_at(sb, user_id) or now_datetime
    payload = {
        "user_id": user_id,
        "plan": "free",
        "analyses_used": 0,
        "analyses_limit": 3,
        "trial_start": trial_start.isoformat(),
        "created_at": now_datetime.isoformat(),
    }

    inserted = False
    try:
        sb.table("usage").insert(payload).execute()
        inserted = True
        logger.info(
            "Initialized usage row for user=%s trial_start=%s",
            user_id,
            trial_start.isoformat(),
        )
    except Exception as exc:
        logger.info("Usage initialization raced for user=%s; re-reading row: %s", user_id, exc)

    created = (
        sb.table("usage")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    created_rows = created.data or []
    if not created_rows:
        raise RuntimeError("Unable to initialize billing usage state")

    return created_rows[0], inserted


@router.post("/init-user")
async def init_user(current_user_id: str = Depends(get_current_user_id)):
    try:
        supabase = _supabase()
        _, created = _ensure_usage_row(supabase, current_user_id)
        return {"success": True, "already_exists": not created}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to initialize usage for user=%s", current_user_id)
        raise HTTPException(status_code=500, detail="Failed to initialize user billing state")


# ------------------------------------------------------------------
# TRIAL & USAGE QUOTA HELPERS
# ------------------------------------------------------------------
def _get_trial_end(trial_start: str | datetime | None) -> datetime | None:
    signup_date = _parse_datetime(trial_start)
    if signup_date is None:
        return None
    return signup_date + timedelta(days=TRIAL_DAYS)


def _is_in_trial(trial_start: str | datetime | None) -> bool:
    trial_end = _get_trial_end(trial_start)
    if trial_end is None:
        return False
    return datetime.now(timezone.utc) < trial_end


def _get_trial_days_left(trial_start: str | datetime | None) -> int:
    trial_end = _get_trial_end(trial_start)
    if trial_end is None:
        return 0
    remaining_seconds = (trial_end - datetime.now(timezone.utc)).total_seconds()
    return max(0, math.ceil(remaining_seconds / 86400))


def check_usage_limit(user_id: str) -> dict[str, Any]:
    try:
        sb = _supabase()
        resp = sb.table("usage").select("*").eq("user_id", user_id).limit(1).execute()
        rows = resp.data or []

        if not rows:
            row, _ = _ensure_usage_row(sb, user_id)
        else:
            row = rows[0]

        plan = row.get("plan", "free")
        used = row.get("analyses_used", 0)
        trial_start = row.get("trial_start") or row.get("created_at")

        if not trial_start:
            logger.error("Usage row missing trial_start/created_at for user=%s", user_id)
            return {
                "allowed": False,
                "plan": "unknown",
                "used": used,
                "limit": row.get("analyses_limit", 0),
                "trial": False,
                "trial_days_left": 0,
                "trial_ends_at": None,
                "server_now": datetime.now(timezone.utc).isoformat(),
                "trial_expired": False,
                "product_locked": True,
                "message": "Unable to verify account access. Please try again.",
            }

        in_trial = _is_in_trial(trial_start)
        days_left = _get_trial_days_left(trial_start)

        if plan in ("starter", "pro"):
            limit = PLAN_CONFIG[plan]["analyses_limit"]
            return {
                "allowed": used < limit,
                "plan": plan,
                "used": used,
                "limit": limit,
                "trial": False,
                "trial_days_left": 0,
                "trial_ends_at": None,
                "server_now": datetime.now(timezone.utc).isoformat(),
                "trial_expired": False,
                "product_locked": False,
            }

        if in_trial:
            trial_end = _get_trial_end(trial_start)
            now = datetime.now(timezone.utc)
            return {
                "allowed": True,
                "plan": "trial",
                "used": used,
                "limit": 20,
                "trial": True,
                "trial_days_left": days_left,
                "trial_ends_at": trial_end.isoformat() if trial_end else None,
                "server_now": now.isoformat(),
                "trial_expired": False,
                "product_locked": False,
                "message": (
                    f"{days_left} days left in your free trial!"
                    if days_left > 1
                    else "Last day of your free trial!"
                ),
            }

        limit = row.get("analyses_limit", 3)
        trial_end = _get_trial_end(trial_start)
        now = datetime.now(timezone.utc)

        return {
            "allowed": False,
            "plan": "free",
            "used": used,
            "limit": limit,
            "trial": False,
            "trial_days_left": 0,
            "trial_ends_at": trial_end.isoformat() if trial_end else None,
            "server_now": now.isoformat(),
            "trial_expired": True,
            "product_locked": True,
            "message": "Your free trial has ended. Choose a paid plan to continue.",
        }

    except Exception as exc:
        logger.exception("Usage check failed -> denying access: %s", exc)
        return {
            "allowed": False,
            "plan": "unknown",
            "used": 0,
            "limit": 0,
            "trial": False,
            "trial_days_left": 0,
            "trial_ends_at": None,
            "server_now": datetime.now(timezone.utc).isoformat(),
            "trial_expired": False,
            "product_locked": True,
            "message": "Unable to verify account access. Please try again.",
        }


def _rpc_bool(sb, function_name: str, params: dict[str, Any]) -> bool:
    response = sb.rpc(function_name, params).execute()
    data = response.data
    if isinstance(data, bool):
        return data
    if isinstance(data, list) and data:
        first = data[0]
        if isinstance(first, dict):
            return bool(next(iter(first.values()), False))
        return bool(first)
    return bool(data)


def increment_usage(user_id: str, max_allowed: int) -> bool:
    if max_allowed <= 0:
        return False
    try:
        sb = _supabase()
        return _rpc_bool(
            sb,
            "consume_analysis_slot",
            {"target_user_id": user_id, "max_allowed": max_allowed},
        )
    except Exception as exc:
        logger.exception("Atomic usage reservation failed for user=%s: %s", user_id, exc)
        return False


def release_analysis_slot(user_id: str) -> bool:
    try:
        sb = _supabase()
        return _rpc_bool(sb, "release_analysis_slot", {"target_user_id": user_id})
    except Exception as exc:
        logger.exception("Atomic usage release failed for user=%s: %s", user_id, exc)
        return False


# ------------------------------------------------------------------
# PADDLE CHECKOUT & CUSTOMER PORTAL
# ------------------------------------------------------------------
@router.post("/create-checkout")
async def create_checkout(
    request: Request,
    current_user_id: str = Depends(get_current_user_id),
):
    """Create a Paddle Billing transaction and return its hosted checkout URL."""
    body = await request.json()
    user_id = current_user_id
    plan = str(body.get("plan", "starter")).strip().lower()

    if plan not in PLAN_CONFIG:
        raise HTTPException(status_code=400, detail=f"Invalid plan: {plan}")

    api_key = _get_paddle_api_key()
    base_url = _get_paddle_base_url()

    price_id = os.getenv(
        "PADDLE_STARTER_PRICE_ID" if plan == "starter" else "PADDLE_PRO_PRICE_ID",
        "",
    ).strip()

    if not price_id:
        raise HTTPException(
            status_code=500,
            detail=f"PADDLE_{plan.upper()}_PRICE_ID not configured",
        )

    frontend_url = os.getenv("FRONTEND_URL", "https://www.dataagentx.app").rstrip("/")

    checkout_email = None
    try:
        from app.core.auth import get_current_user

        current_user = await get_current_user(request)
        authenticated_email = current_user.get("email") if current_user else None
        if authenticated_email:
            checkout_email = str(authenticated_email).strip()
    except Exception:
        logger.warning("Could not resolve authenticated email for checkout user=%s", user_id)

    # Reuse existing Paddle customer ID if stored on usage row
    existing_customer_id = None
    try:
        sb = _supabase()
        usage_resp = (
            sb.table("usage")
            .select("stripe_customer_id")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        cid = str((usage_resp.data or [{}])[0].get("stripe_customer_id") or "").strip()
        if cid.startswith("ctm_"):
            existing_customer_id = cid
    except Exception:
        pass

    payload: dict[str, Any] = {
        "items": [{"price_id": price_id, "quantity": 1}],
        "custom_data": {
            "user_id": user_id,
            "plan": plan,
        },
        "checkout": {
            "url": f"{frontend_url}/dashboard?upgraded=true&plan={plan}",
        },
    }

    if existing_customer_id:
        payload["customer_id"] = existing_customer_id
    elif checkout_email:
        # Paddle allows pre-filling customer email via customer object or checkout settings
        payload["custom_data"]["customer_email"] = checkout_email

    try:
        async with httpx.AsyncClient() as client:
            res = await client.post(
                f"{base_url}/transactions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
                timeout=30,
            )

        if res.status_code not in (200, 201):
            logger.error("Paddle transaction failed: %s %s", res.status_code, res.text)
            raise HTTPException(
                status_code=502,
                detail=f"Paddle checkout creation failed ({res.status_code}).",
            )

        data = res.json().get("data") or {}
        checkout_obj = data.get("checkout") or {}
        checkout_url = checkout_obj.get("url")
        transaction_id = str(data.get("id") or "")

        if not checkout_url:
            logger.error("Paddle transaction missing checkout.url: %s", data)
            raise HTTPException(
                status_code=502,
                detail="Paddle did not return a checkout URL. Ensure Default Payment Link is set in Paddle Checkout Settings.",
            )

        logger.info(
            "Paddle checkout created: user=%s plan=%s txn=%s price=%s",
            user_id,
            plan,
            transaction_id,
            price_id,
        )

        return {
            "url": checkout_url,
            "transaction_id": transaction_id,
        }

    except HTTPException:
        raise
    except httpx.HTTPError as exc:
        logger.exception("Paddle API network error")
        raise HTTPException(status_code=502, detail=f"Paddle API error: {exc}")


@router.post("/portal")
async def create_customer_portal_session(
    current_user_id: str = Depends(get_current_user_id),
):
    """Generate a temporary Paddle Customer Portal URL for managing subscriptions/invoices."""
    sb = _supabase()
    usage_resp = (
        sb.table("usage")
        .select("stripe_customer_id")
        .eq("user_id", current_user_id)
        .limit(1)
        .execute()
    )
    customer_id = str((usage_resp.data or [{}])[0].get("stripe_customer_id") or "").strip()
    if not customer_id or not customer_id.startswith("ctm_"):
        raise HTTPException(status_code=404, detail="No active Paddle billing profile found.")

    api_key = _get_paddle_api_key()
    base_url = _get_paddle_base_url()

    try:
        async with httpx.AsyncClient() as client:
            res = await client.post(
                f"{base_url}/customers/{customer_id}/portal-sessions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={},
                timeout=30,
            )
        if res.status_code not in (200, 201):
            logger.error("Paddle portal session failed: %s %s", res.status_code, res.text)
            raise HTTPException(status_code=502, detail="Unable to open billing portal.")

        urls = (res.json().get("data") or {}).get("urls") or {}
        overview_url = (urls.get("general") or {}).get("overview")
        if not overview_url:
            raise HTTPException(status_code=502, detail="Billing portal URL unavailable.")

        return {"url": overview_url}
    except HTTPException:
        raise
    except httpx.HTTPError as exc:
        logger.exception("Paddle portal API error")
        raise HTTPException(status_code=502, detail=f"Paddle API error: {exc}")


# ------------------------------------------------------------------
# PADDLE WEBHOOK SIGNATURE VERIFICATION
# ------------------------------------------------------------------
def _verify_paddle_signature(raw_body: bytes, sig_header: str, secret: str) -> bool:
    """
    Verify Paddle Billing `Paddle-Signature: ts=<unix_ts>;h1=<hex_hmac>` header.
    Signed payload format: `<ts>:<raw_body>`.
    """
    if not sig_header or not secret:
        return False

    parts: dict[str, str] = {}
    for item in sig_header.split(";"):
        k, _, v = item.strip().partition("=")
        if k and v:
            parts[k] = v

    ts_str = parts.get("ts", "")
    h1 = parts.get("h1", "")
    if not ts_str or not h1:
        return False

    try:
        ts_val = int(ts_str)
        now_ts = int(datetime.now(timezone.utc).timestamp())
        # Reject webhooks older than 5 minutes to prevent replay attacks
        if abs(now_ts - ts_val) > 300:
            logger.warning("Paddle webhook timestamp outside tolerance window: ts=%s", ts_val)
            return False
    except ValueError:
        return False

    signed_payload = f"{ts_str}:".encode("utf-8") + raw_body
    expected = hmac.new(
        secret.encode("utf-8"),
        signed_payload,
        hashlib.sha256,
    ).hexdigest()

    return hmac.compare_digest(expected, h1)


def _extract_paddle_amount(data: dict[str, Any]) -> float | None:
    """Convert Paddle lowest-denomination cent string (e.g. '2900') to float dollars."""
    details = data.get("details") or {}
    totals = details.get("totals") or {}

    raw_val = totals.get("subtotal") or totals.get("total")
    if raw_val is None:
        return None
    try:
        return round(float(raw_val) / 100.0, 2)
    except (TypeError, ValueError):
        return None


def _resolve_plan_from_paddle_data(data: dict[str, Any], custom: dict[str, Any]) -> str:
    plan = str(custom.get("plan") or "").strip().lower()
    if plan in PLAN_CONFIG:
        return plan

    starter_price = os.getenv("PADDLE_STARTER_PRICE_ID", "").strip()
    pro_price = os.getenv("PADDLE_PRO_PRICE_ID", "").strip()

    for item in data.get("items") or []:
        if not isinstance(item, dict):
            continue
        price_obj = item.get("price") or {}
        pid = str(item.get("price_id") or price_obj.get("id") or "").strip()
        if pid and pid == pro_price:
            return "pro"
        if pid and pid == starter_price:
            return "starter"

    return "starter"


# ------------------------------------------------------------------
# FIRST-PARTY REFERRAL COMMISSION CREATION & REVERSAL
# ------------------------------------------------------------------
async def _create_referral_commission(
    sb,
    *,
    user_id: str,
    plan: str,
    event_id: str,
    event_type: str,
    data: dict[str, Any],
) -> None:
    if not user_id or plan not in PLAN_CONFIG:
        return

    try:
        referral_response = (
            sb.table("referrals")
            .select("*")
            .eq("referred_user_id", user_id)
            .limit(1)
            .execute()
        )
        referrals = referral_response.data or []
        if not referrals:
            return

        referral = referrals[0]
        partner_id = referral.get("partner_id")
        referral_id = referral.get("id")
        if not partner_id or not referral_id:
            return

        partner_response = (
            sb.table("partners")
            .select("id, commission_percentage, commission_duration_months, status")
            .eq("id", partner_id)
            .limit(1)
            .execute()
        )
        partners = partner_response.data or []
        if not partners or partners[0].get("status") != "active":
            return

        partner = partners[0]
        commission_percentage = float(partner.get("commission_percentage") or 30)
        commission_duration_months = int(partner.get("commission_duration_months") or 12)

        now = datetime.now(timezone.utc)
        eligible_until_raw = referral.get("commission_eligible_until")
        if eligible_until_raw:
            eligible_until = _parse_datetime(eligible_until_raw)
            if eligible_until and now > eligible_until:
                logger.info("Referral %s commission window expired; skipping", referral_id)
                return

        payment_id = str(data.get("id") or "")
        provider_event_id = f"{event_type}:{payment_id}" if payment_id else event_id
        if not provider_event_id:
            return

        existing_response = (
            sb.table("commissions")
            .select("id")
            .eq("provider_event_id", provider_event_id)
            .limit(1)
            .execute()
        )
        if existing_response.data:
            return

        currency = str(data.get("currency_code") or "USD").upper()
        payment_amount = _extract_paddle_amount(data)
        if payment_amount is None:
            payment_amount = float(PLAN_CONFIG[plan]["amount"])

        if payment_amount <= 0:
            return

        commission_amount = round(payment_amount * (commission_percentage / 100.0), 2)
        if commission_amount <= 0:
            return

        update_referral: dict[str, Any] = {}
        if not referral.get("converted_at"):
            update_referral["converted_at"] = now.isoformat()
            month = now.month - 1 + commission_duration_months
            year = now.year + month // 12
            month = month % 12 + 1
            day = min(now.day, calendar.monthrange(year, month)[1])
            eligibility_until = now.replace(year=year, month=month, day=day)
            update_referral["commission_eligible_until"] = eligibility_until.isoformat()

        if referral.get("status") != "converted":
            update_referral["status"] = "converted"

        if update_referral:
            sb.table("referrals").update(update_referral).eq("id", referral_id).execute()

        subscription_id = str(data.get("subscription_id") or "")

        commission_row = {
            "partner_id": partner_id,
            "referred_user_id": user_id,
            "referral_id": referral_id,
            "subscription_id": subscription_id or None,
            "payment_id": payment_id or provider_event_id,
            "provider_event_id": provider_event_id,
            "amount": commission_amount,
            "commission_percentage": commission_percentage,
            "currency": currency,
            "status": "pending",
            "earned_at": now.isoformat(),
        }

        try:
            sb.table("commissions").insert(commission_row).execute()
            logger.info(
                "Commission created: partner=%s user=%s amount=%s %s event=%s",
                partner_id,
                user_id,
                commission_amount,
                currency,
                provider_event_id,
            )
        except Exception as insert_error:
            err = str(insert_error).lower()
            if "duplicate" in err or "unique" in err:
                return
            raise

    except Exception:
        logger.exception("Failed to create referral commission for user=%s", user_id)
        raise


async def _reverse_referral_commission(sb, *, data: dict[str, Any]) -> None:
    """Reverse referral commission when a Paddle refund adjustment is approved."""
    try:
        action = str(data.get("action") or "").lower()
        status = str(data.get("status") or "").lower()
        if action != "refund" or status != "approved":
            return

        payment_id = str(data.get("transaction_id") or "")
        if not payment_id:
            return

        commission_response = (
            sb.table("commissions")
            .select("id,amount,status,payment_id")
            .eq("payment_id", payment_id)
            .limit(1)
            .execute()
        )
        commissions = commission_response.data or []
        if not commissions or commissions[0].get("status") == "reversed":
            return

        commission = commissions[0]
        sb.table("commissions").update(
            {
                "status": "reversed",
                "reversed_at": datetime.now(timezone.utc).isoformat(),
            }
        ).eq("id", commission["id"]).execute()

        logger.info("Commission reversed: commission=%s payment=%s", commission["id"], payment_id)
    except Exception:
        logger.exception("Failed to reverse referral commission for adjustment=%s", data.get("id"))
        raise


# ------------------------------------------------------------------
# PADDLE WEBHOOK ENDPOINT
# ------------------------------------------------------------------
@router.post("/webhook")
async def paddle_webhook(request: Request):
    webhook_secret = os.getenv("PADDLE_WEBHOOK_SECRET", "").strip()
    raw_body = await request.body()
    sig_header = request.headers.get("Paddle-Signature", "")

    if not webhook_secret:
        logger.error("PADDLE_WEBHOOK_SECRET is not configured")
        raise HTTPException(status_code=500, detail="Webhook security is not configured")

    if not _verify_paddle_signature(raw_body, sig_header, webhook_secret):
        logger.warning("Invalid Paddle webhook signature")
        raise HTTPException(status_code=400, detail="Invalid signature")

    try:
        event = json.loads(raw_body)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid payload")

    event_id = str(event.get("event_id") or "")
    event_type = str(event.get("event_type") or "")
    data = event.get("data") or {}
    custom = data.get("custom_data") or {}

    user_id = str(custom.get("user_id") or "").strip()
    plan = _resolve_plan_from_paddle_data(data, custom)

    logger.info("Paddle webhook: %s event_id=%s user=%s plan=%s", event_type, event_id, user_id, plan)

    sb = _supabase()

    # 1. Completed payment -> credit affiliate + activate/renew plan quota
    if event_type == "transaction.completed":
        if user_id and plan in PLAN_CONFIG:
            try:
                await _create_referral_commission(
                    sb,
                    user_id=user_id,
                    plan=plan,
                    event_id=event_id,
                    event_type=event_type,
                    data=data,
                )
            except Exception:
                logger.exception("Referral commission failed; continuing plan activation user=%s", user_id)

            limit = PLAN_CONFIG[plan]["analyses_limit"]
            customer_id = str(data.get("customer_id") or "")
            transaction_id = str(data.get("id") or "")
            origin = str(data.get("origin") or "").lower()
            billing_reason = "renewal" if "recurring" in origin else "initial"

            try:
                if transaction_id:
                    sb.rpc(
                        "apply_billing_payment",
                        {
                            "target_user_id": user_id,
                            "target_plan": plan,
                            "target_limit": limit,
                            "target_customer_id": customer_id,
                            "target_invoice_id": transaction_id,
                            "target_billing_reason": billing_reason,
                        },
                    ).execute()
                else:
                    sb.table("usage").upsert(
                        {
                            "user_id": user_id,
                            "plan": plan,
                            "analyses_limit": limit,
                            "stripe_customer_id": customer_id,
                        },
                        on_conflict="user_id",
                    ).execute()

                logger.info("Paid plan state updated via Paddle: user=%s plan=%s", user_id, plan)
            except Exception:
                logger.exception("Failed to update paid plan state for user=%s", user_id)

    # 2. Refund approved -> reverse affiliate commission
    elif event_type in ("adjustment.created", "adjustment.updated"):
        await _reverse_referral_commission(sb, data=data)

    # 3. Subscription canceled -> stop future affiliate commissions; downgrade if already canceled
    elif event_type == "subscription.canceled":
        if user_id:
            status = str(data.get("status") or "").lower()
            if status == "canceled":
                try:
                    sb.table("usage").update(
                        {
                            "plan": "free",
                            "analyses_limit": 3,
                            "analyses_used": 0,
                        }
                    ).eq("user_id", user_id).execute()
                    logger.info("Downgraded to free after Paddle cancellation: user=%s", user_id)
                except Exception:
                    logger.exception("Failed to downgrade user %s", user_id)

            try:
                now = datetime.now(timezone.utc)
                referral_response = (
                    sb.table("referrals")
                    .select("id, commission_eligible_until")
                    .eq("referred_user_id", user_id)
                    .limit(1)
                    .execute()
                )
                referrals = referral_response.data or []
                if referrals:
                    referral = referrals[0]
                    eligibility_until = _parse_datetime(referral.get("commission_eligible_until"))
                    if eligibility_until and now < eligibility_until:
                        sb.table("referrals").update(
                            {"commission_eligible_until": now.isoformat()}
                        ).eq("id", referral["id"]).execute()
                        logger.info("Referral commissions stopped: user=%s", user_id)
            except Exception:
                logger.exception("Failed to stop referral commissions for user=%s", user_id)

    return JSONResponse({"received": True})


# ------------------------------------------------------------------
# ADMIN METRICS, USAGE & TRIAL ENDPOINTS
# ------------------------------------------------------------------
@router.get("/admin/metrics")
async def get_admin_metrics(admin=Depends(require_admin)):
    try:
        sb = _supabase()
        rows: list[dict[str, Any]] = []
        page_size = 1000
        offset = 0

        while True:
            response = (
                sb.table("usage")
                .select(
                    "user_id,plan,created_at,trial_start,"
                    "analyses_used,analyses_limit,is_test_account"
                )
                .range(offset, offset + page_size - 1)
                .execute()
            )
            page_rows = response.data or []
            rows.extend(page_rows)
            if len(page_rows) < page_size:
                break
            offset += page_size
            if offset > 1_000_000:
                break

        now = datetime.now(timezone.utc)
        cutoff_7d = now - timedelta(days=7)
        cutoff_30d = now - timedelta(days=30)

        total_users = len(rows)
        starter_customers = 0
        pro_customers = 0
        trial_users = 0
        free_users = 0
        analyses_used = 0
        new_users_7d = 0
        new_users_30d = 0

        admin_user_ids: set[str] = set()
        try:
            admin_response = sb.table("admin_users").select("user_id").execute()
            admin_user_ids = {
                str(r["user_id"]) for r in (admin_response.data or []) if r.get("user_id")
            }
        except Exception:
            pass

        for row in rows:
            plan = str(row.get("plan") or "free").lower()
            is_business_customer = (
                str(row.get("user_id") or "") not in admin_user_ids
                and not bool(row.get("is_test_account", False))
            )

            try:
                analyses_used += int(row.get("analyses_used") or 0)
            except (TypeError, ValueError):
                pass

            created_at = _parse_datetime(row.get("created_at"))
            if created_at:
                if created_at >= cutoff_7d:
                    new_users_7d += 1
                if created_at >= cutoff_30d:
                    new_users_30d += 1

            if plan == "starter":
                if is_business_customer:
                    starter_customers += 1
                continue

            if plan == "pro":
                if is_business_customer:
                    pro_customers += 1
                continue

            trial_start_raw = row.get("trial_start") or row.get("created_at")
            if _is_in_trial(trial_start_raw):
                trial_users += 1
            else:
                free_users += 1

        paying_customers = starter_customers + pro_customers
        current_mrr = round(
            starter_customers * PLAN_CONFIG["starter"]["amount"]
            + pro_customers * PLAN_CONFIG["pro"]["amount"],
            2,
        )

        return {
            "success": True,
            "generated_at": now.isoformat(),
            "total_users": total_users,
            "paying_customers": paying_customers,
            "starter_customers": starter_customers,
            "pro_customers": pro_customers,
            "trial_users": trial_users,
            "free_users": free_users,
            "current_mrr": current_mrr,
            "new_users_7d": new_users_7d,
            "new_users_30d": new_users_30d,
            "analyses_used": analyses_used,
            "plan_breakdown": {
                "starter": starter_customers,
                "pro": pro_customers,
                "trial": trial_users,
                "free": free_users,
            },
            "admin_user_id": admin.get("id"),
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to load admin business metrics")
        raise HTTPException(status_code=500, detail="Failed to load admin business metrics")


@router.get("/usage")
async def get_usage(current_user_id: str = Depends(get_current_user_id)):
    try:
        access = check_usage_limit(current_user_id)
        return {
            "plan": access.get("plan", "free"),
            "analyses_used": access.get("used", 0),
            "analyses_limit": access.get("limit", 3),
            "can_analyze": access.get("allowed", False),
            "trial": access.get("trial", False),
            "trial_days_left": access.get("trial_days_left", 0),
            "trial_ends_at": access.get("trial_ends_at"),
            "server_now": access.get("server_now"),
            "trial_expired": access.get("trial_expired", False),
            "product_locked": access.get("product_locked", False),
            "message": access.get("message"),
        }
    except Exception:
        logger.exception("Failed to get usage for %s", current_user_id)
        raise HTTPException(status_code=500, detail="Failed to get usage")


@router.get("/trial")
async def get_trial_status(current_user_id: str = Depends(get_current_user_id)):
    try:
        access = check_usage_limit(current_user_id)
        return {
            "in_trial": access.get("trial", False),
            "days_left": access.get("trial_days_left", 0),
            "trial_ends_at": access.get("trial_ends_at"),
            "server_now": access.get("server_now"),
            "plan": access.get("plan", "free"),
            "trial_expired": access.get("trial_expired", False),
            "product_locked": access.get("product_locked", False),
        }
    except Exception:
        logger.exception("Trial status failed for %s", current_user_id)
        raise HTTPException(status_code=500, detail="Failed to get trial status")
