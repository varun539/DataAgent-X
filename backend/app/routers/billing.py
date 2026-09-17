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
from fastapi import APIRouter, HTTPException, Request, Depends
from fastapi.responses import JSONResponse
from supabase import create_client

from app.core.auth import require_admin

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


async def _create_referral_commission(
    sb,
    *,
    user_id: str,
    plan: str,
    event: dict[str, Any],
    event_name: str,
) -> None:
    """
    Create a commission for a successful Lemon Squeezy subscription payment.

    Rules:
    - 30% commission by default, using the partner's configured percentage.
    - Commission is valid only while the referral is eligible.
    - First successful payment converts the referral and starts the
      12-month commission eligibility window.
    - Duplicate webhook deliveries are ignored using provider_event_id.
    """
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
            logger.info(
                "No referral found for paying user=%s; no commission",
                user_id,
            )
            return

        referral = referrals[0]

        partner_id = referral.get("partner_id")
        referral_id = referral.get("id")

        if not partner_id or not referral_id:
            logger.warning(
                "Referral is missing partner_id/referral_id for user=%s",
                user_id,
            )
            return

        # Only active partners can receive new commissions.
        partner_response = (
            sb.table("partners")
            .select("id, commission_percentage, commission_duration_months, status")
            .eq("id", partner_id)
            .limit(1)
            .execute()
        )

        partners = partner_response.data or []

        if not partners:
            logger.warning(
                "Partner %s not found for referral %s",
                partner_id,
                referral_id,
            )
            return

        partner = partners[0]

        if partner.get("status") != "active":
            logger.info(
                "Partner %s is not active; no commission",
                partner_id,
            )
            return

        commission_percentage = float(
            partner.get("commission_percentage") or 30
        )

        commission_duration_months = int(
            partner.get("commission_duration_months") or 12
        )

        # Lemon Squeezy payment webhooks identify the payment/invoice
        # through data.id. We combine it with the event name so that
        # different events for the same invoice remain distinguishable.
        data = event.get("data") or {}
        payment_id = str(data.get("id") or "")

        provider_event_id = (
            f"{event_name}:{payment_id}"
            if payment_id
            else ""
        )

        if not provider_event_id:
            logger.warning(
                "Missing Lemon Squeezy payment/invoice ID; "
                "cannot safely create commission"
            )
            return

        # Idempotency check before creating anything.
        existing_response = (
            sb.table("commissions")
            .select("id")
            .eq("provider_event_id", provider_event_id)
            .limit(1)
            .execute()
        )

        if existing_response.data:
            logger.info(
                "Commission already exists for provider event %s",
                provider_event_id,
            )
            return

        attributes = data.get("attributes") or {}

        # Subscription payment invoice payloads contain the amount and
        # currency in the invoice data. Prefer USD amount when available;
        # otherwise use the invoice currency amount.
        currency = str(
            attributes.get("currency") or "USD"
        ).upper()

        payment_amount = (
            attributes.get("subtotal")
            or attributes.get("total")
            or attributes.get("subtotal_usd")
            or attributes.get("total_usd")
        )

        if payment_amount is None:
            logger.error(
                "Lemon Squeezy payment amount missing; "
                "commission not created: user=%s event=%s",
                user_id,
                provider_event_id,
            )
            return

        try:
            payment_amount = float(payment_amount)
        except (TypeError, ValueError):
            logger.error(
                "Invalid Lemon Squeezy payment amount=%r; "
                "commission not created: user=%s event=%s",
                payment_amount,
                user_id,
                provider_event_id,
            )
            return

        # Lemon Squeezy sends monetary amounts in the currency's
        # smallest unit (for USD, cents). Convert to major units.
        payment_amount = round(payment_amount / 100, 2)

        commission_amount = round(
            payment_amount * commission_percentage / 100,
            2,
        )

        # Check eligibility.
        now = datetime.now(timezone.utc)

        eligibility_until_raw = referral.get(
            "commission_eligible_until"
        )

        if eligibility_until_raw:
            if isinstance(eligibility_until_raw, str):
                eligibility_until = datetime.fromisoformat(
                    eligibility_until_raw.replace("Z", "+00:00")
                )
            else:
                eligibility_until = eligibility_until_raw

            if eligibility_until.tzinfo is None:
                eligibility_until = eligibility_until.replace(
                    tzinfo=timezone.utc
                )

            if now > eligibility_until:
                logger.info(
                    "Referral commission window expired: referral=%s",
                    referral_id,
                )
                return

        # First successful payment:
        # establish the 12-month commission eligibility window.
        update_referral: dict[str, Any] = {}

        if not referral.get("converted_at"):
            update_referral["converted_at"] = now.isoformat()

            # Add months safely without introducing another dependency.
            # 12 months is the current default, but partner-specific
            # durations are respected.
            month = now.month - 1 + commission_duration_months
            year = now.year + month // 12
            month = month % 12 + 1

            # Clamp the day to the last valid day of the target month.
            import calendar

            day = min(
                now.day,
                calendar.monthrange(year, month)[1],
            )

            eligibility_until = now.replace(
                year=year,
                month=month,
                day=day,
            )

            update_referral["commission_eligible_until"] = (
                eligibility_until.isoformat()
            )

        if referral.get("status") != "converted":
            update_referral["status"] = "converted"

        if update_referral:
            sb.table("referrals").update(
                update_referral
            ).eq("id", referral_id).execute()

        subscription_id = str(
            attributes.get("subscription_id") or ""
        )

        commission_row = {
            "partner_id": partner_id,
            "referred_user_id": user_id,
            "referral_id": referral_id,
            "subscription_id": subscription_id or None,
            "payment_id": payment_id,
            "provider_event_id": provider_event_id,
            "amount": commission_amount,
            "commission_percentage": commission_percentage,
            "currency": currency,
            "status": "pending",
            "earned_at": now.isoformat(),
        }

        try:
            sb.table("commissions").insert(
                commission_row
            ).execute()
        except Exception as insert_error:
            # The DB unique index protects us if Lemon Squeezy sends
            # the same event concurrently.
            if "duplicate" in str(insert_error).lower() or "unique" in str(insert_error).lower():
                logger.info(
                    "Duplicate commission prevented for %s",
                    provider_event_id,
                )
                return
            raise

        logger.info(
            "💰 Commission created: partner=%s user=%s amount=%s %s "
            "percentage=%s event=%s",
            partner_id,
            user_id,
            commission_amount,
            currency,
            commission_percentage,
            provider_event_id,
        )

    except Exception:
        logger.exception(
            "Failed to create referral commission for user=%s",
            user_id,
        )
        raise


async def _reverse_referral_commission(
    sb,
    *,
    event: dict[str, Any],
    event_name: str,
) -> None:
    """
    Reverse the referral commission associated with a refunded
    Lemon Squeezy subscription invoice.

    Full refunds reverse the existing commission without deleting it.
    Repeated refund webhooks are safe because an already-reversed
    commission is left unchanged.
    """
    if event_name != "subscription_payment_refunded":
        return

    try:
        data = event.get("data") or {}
        payment_id = str(data.get("id") or "")

        if not payment_id:
            logger.warning(
                "Refund webhook missing subscription invoice ID; "
                "cannot reverse commission"
            )
            return

        attributes = data.get("attributes") or {}

        refund_status = str(
            attributes.get("status") or ""
        ).lower()

        refunded = attributes.get("refunded") is True

        # We only reverse a commission for a full refund.
        # Lemon Squeezy represents partial refunds separately.
        if refund_status != "refunded" and not refunded:
            logger.info(
                "Refund event is not a full refund; "
                "no commission reversal: payment=%s status=%s",
                payment_id,
                refund_status,
            )
            return

        commission_response = (
            sb.table("commissions")
            .select("id,amount,status,payment_id,reversed_at")
            .eq("payment_id", payment_id)
            .limit(1)
            .execute()
        )

        commissions = commission_response.data or []

        if not commissions:
            logger.info(
                "No referral commission found for refunded payment=%s",
                payment_id,
            )
            return

        commission = commissions[0]

        if commission.get("status") == "reversed":
            logger.info(
                "Commission already reversed: payment=%s commission=%s",
                payment_id,
                commission.get("id"),
            )
            return

        now = datetime.now(timezone.utc)

        (
            sb.table("commissions")
            .update({
                "status": "reversed",
                "reversed_at": now.isoformat(),
            })
            .eq("id", commission["id"])
            .execute()
        )

        logger.info(
            "↩️ Commission reversed: commission=%s payment=%s amount=%s",
            commission.get("id"),
            payment_id,
            commission.get("amount"),
        )

    except Exception:
        logger.exception(
            "Failed to reverse referral commission for payment=%s",
            event.get("data", {}).get("id"),
        )
        raise


# ─────────────────────────────────────────────
# WEBHOOK
# ─────────────────────────────────────────────

@router.post("/webhook")
async def lemonsqueezy_webhook(request: Request):
    webhook_secret = os.getenv("LEMONSQUEEZY_WEBHOOK_SECRET", "")
    payload        = await request.body()
    sig_header     = request.headers.get("X-Signature", "")

    # Verify signature — fail closed in production.
    if not webhook_secret:
        logger.error("LEMONSQUEEZY_WEBHOOK_SECRET is not configured")
        raise HTTPException(500, "Webhook security is not configured")

    if not sig_header:
        logger.warning("Missing LS webhook signature")
        raise HTTPException(400, "Missing signature")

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

    # Successful subscription payment → create referral commission.
    # This runs before the existing usage upgrade logic.
    if event_name == "subscription_payment_success":
        await _create_referral_commission(
            sb,
            user_id=user_id,
            plan=plan,
            event=event,
            event_name=event_name,
        )

    # Refunded subscription payment → reverse the existing commission.
    if event_name == "subscription_payment_refunded":
        await _reverse_referral_commission(
            sb,
            event=event,
            event_name=event_name,
        )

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
    # and stop future referral commissions.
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

            # Stop future referral commissions while preserving
            # all historical commission records.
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
                    eligibility_until_raw = referral.get(
                        "commission_eligible_until"
                    )

                    if eligibility_until_raw:
                        if isinstance(eligibility_until_raw, str):
                            eligibility_until = datetime.fromisoformat(
                                eligibility_until_raw.replace("Z", "+00:00")
                            )
                        else:
                            eligibility_until = eligibility_until_raw

                        if eligibility_until.tzinfo is None:
                            eligibility_until = eligibility_until.replace(
                                tzinfo=timezone.utc
                            )

                        # Only shorten an active commission window.
                        # Historical commission rows remain unchanged.
                        if now < eligibility_until:
                            sb.table("referrals").update({
                                "commission_eligible_until": now.isoformat(),
                            }).eq(
                                "id",
                                referral["id"],
                            ).execute()

                            logger.info(
                                "Referral commissions stopped: "
                                "user=%s referral=%s",
                                user_id,
                                referral["id"],
                            )
                        else:
                            logger.info(
                                "Referral commission window already expired: "
                                "user=%s referral=%s",
                                user_id,
                                referral["id"],
                            )
                    else:
                        logger.info(
                            "No active commission window to stop: "
                            "user=%s referral=%s",
                            user_id,
                            referral["id"],
                        )
                else:
                    logger.info(
                        "No referral found to stop commissions: user=%s",
                        user_id,
                    )

            except Exception:
                logger.exception(
                    "Failed to stop referral commissions for user=%s",
                    user_id,
                )

    return JSONResponse({"received": True})



# ─────────────────────────────────────────────
# ADMIN BUSINESS METRICS
# ─────────────────────────────────────────────

@router.get("/admin/metrics")
async def get_admin_metrics(
    admin=Depends(require_admin),
):
    """
    Return live business metrics for the internal Admin dashboard.

    The metrics are derived from the application's `usage` table:
    - total users = all initialized usage records
    - paying customers = Starter + Pro users
    - current MRR = Starter users * $29 + Pro users * $49
    - trial users = non-paid users still inside the 7-day trial
    - free users = non-paid users whose trial has ended
    - new users = users whose usage row was created in the last 7/30 days

    Historical gross revenue is intentionally not reported here because the
    current database does not maintain a complete payment ledger. MRR is the
    reliable current run-rate metric available from subscription state.
    """
    try:
        sb = _supabase()

        # Supabase responses are paginated. Read in pages so the dashboard
        # remains accurate beyond the default 1,000-row API limit.
        rows: list[dict[str, Any]] = []
        page_size = 1000
        offset = 0

        while True:
            response = (
                sb.table("usage")
                .select(
                    "user_id,plan,created_at,trial_start,"
                    "analyses_used,analyses_limit"
                )
                .range(offset, offset + page_size - 1)
                .execute()
            )

            page_rows = response.data or []
            rows.extend(page_rows)

            if len(page_rows) < page_size:
                break

            offset += page_size

            # Safety guard for accidental runaway pagination.
            if offset > 1_000_000:
                logger.error(
                    "Admin metrics pagination exceeded safety limit"
                )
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

        for row in rows:
            plan = str(row.get("plan") or "free").lower()

            try:
                analyses_used += int(row.get("analyses_used") or 0)
            except (TypeError, ValueError):
                pass

            created_raw = row.get("created_at")
            created_at = None

            if created_raw:
                try:
                    if isinstance(created_raw, str):
                        created_at = datetime.fromisoformat(
                            created_raw.replace("Z", "+00:00")
                        )
                    else:
                        created_at = created_raw

                    if created_at.tzinfo is None:
                        created_at = created_at.replace(
                            tzinfo=timezone.utc
                        )
                except Exception:
                    created_at = None

            if created_at:
                if created_at >= cutoff_7d:
                    new_users_7d += 1
                if created_at >= cutoff_30d:
                    new_users_30d += 1

            if plan == "starter":
                starter_customers += 1
                continue

            if plan == "pro":
                pro_customers += 1
                continue

            trial_start_raw = (
                row.get("trial_start")
                or row.get("created_at")
            )

            in_trial = False

            if trial_start_raw:
                try:
                    if isinstance(trial_start_raw, str):
                        trial_start = datetime.fromisoformat(
                            trial_start_raw.replace("Z", "+00:00")
                        )
                    else:
                        trial_start = trial_start_raw

                    if trial_start.tzinfo is None:
                        trial_start = trial_start.replace(
                            tzinfo=timezone.utc
                        )

                    in_trial = (
                        now
                        < trial_start + timedelta(days=TRIAL_DAYS)
                    )
                except Exception:
                    in_trial = False

            if in_trial:
                trial_users += 1
            else:
                free_users += 1

        paying_customers = (
            starter_customers + pro_customers
        )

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
        raise HTTPException(
            500,
            "Failed to load admin business metrics",
        )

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
