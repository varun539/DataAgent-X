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
import math
from urllib.parse import quote
from datetime import datetime, timezone, timedelta
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Request, Depends
from fastapi.responses import JSONResponse
from supabase import create_client

from app.core.auth import require_admin, get_current_user_id

logger = logging.getLogger("dataagentx.billing")

router = APIRouter()

TRIAL_DAYS = 7

PLAN_CONFIG = {
    "starter": {
        "analyses_limit": 30,
        "name": "Starter",
        "amount": 29,
        "variant_id": os.getenv("LEMONSQUEEZY_STARTER_ID", ""),
    },
    "pro": {
        "analyses_limit": 100,
        "name": "Pro",
        "amount": 49,
        "variant_id": os.getenv("LEMONSQUEEZY_PRO_ID", ""),
    },
}


def _get_ls_api_key() -> str:
    key = os.getenv("LEMONSQUEEZY_API_KEY", "")

    if not key:
        raise HTTPException(
            status_code=500,
            detail="LEMONSQUEEZY_API_KEY not configured",
        )

    return key


def _get_store_id() -> str:
    sid = os.getenv("LEMONSQUEEZY_STORE_ID", "")

    if not sid:
        raise HTTPException(
            status_code=500,
            detail="LEMONSQUEEZY_STORE_ID not configured",
        )

    return sid


def _get_ls_test_mode() -> bool:
    """
    Decide whether Lemon Squeezy checkouts must be created in Test Mode.

    For the current production testing phase this defaults to True.
    Set LEMONSQUEEZY_TEST_MODE=false before switching the integration
    back to live payments.
    """
    raw = os.getenv("LEMONSQUEEZY_TEST_MODE", "true").strip().lower()

    if raw in ("1", "true", "yes", "on"):
        return True

    if raw in ("0", "false", "no", "off"):
        return False

    raise HTTPException(
        status_code=500,
        detail=(
            "LEMONSQUEEZY_TEST_MODE must be true or false"
        ),
    )


def _supabase():
    url = (
        os.getenv("SUPABASE_URL")
        or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    )

    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    if not url or not key:
        raise RuntimeError("Missing Supabase credentials")

    return create_client(url, key)


# ─────────────────────────────────────────────
# INITIALIZE USER
# ─────────────────────────────────────────────

def _get_auth_created_at(sb, user_id: str) -> datetime | None:
    """Return the Supabase Auth account creation timestamp when available."""
    try:
        response = sb.auth.admin.get_user_by_id(user_id)
        user = getattr(response, "user", None)
        created_at = getattr(user, "created_at", None) if user else None
        return _parse_datetime(created_at)
    except Exception as exc:
        logger.warning(
            "Could not read Auth created_at for user=%s: %s",
            user_id,
            exc,
        )
        return None


def _ensure_usage_row(sb, user_id: str) -> tuple[dict[str, Any], bool]:
    """
    Return the single usage row for a user, creating it exactly once from the
    Auth account creation timestamp when possible. Existing rows are never
    rewritten, so trial_start cannot reset on refresh or dashboard access.

    The insert path re-reads after a conflict so concurrent callers converge
    on the same persisted row. The database should enforce a unique user_id
    constraint for full concurrency guarantees.
    """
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
            "Initialized usage row for authenticated user=%s trial_start=%s",
            user_id,
            trial_start.isoformat(),
        )
    except Exception as exc:
        # Another concurrent request may have inserted the row first. Re-read
        # before failing so both callers use the same persisted trial_start.
        logger.info(
            "Usage initialization raced for user=%s; re-reading row: %s",
            user_id,
            exc,
        )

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
async def init_user(
    current_user_id: str = Depends(get_current_user_id),
):
    """
    Initialize billing/usage state for the authenticated user.

    Security:
    - The user ID comes from the validated Supabase access token.
    - A client-supplied user_id is never trusted.
    """

    user_id = current_user_id

    try:
        supabase = _supabase()
        _, created = _ensure_usage_row(supabase, user_id)

        return {
            "success": True,
            "already_exists": not created,
        }

    except HTTPException:
        raise

    except Exception:
        logger.exception(
            "Failed to initialize usage for user=%s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to initialize user billing state",
        )


# ─────────────────────────────────────────────
# TRIAL HELPERS
# ─────────────────────────────────────────────

def _parse_datetime(value: str | datetime | None) -> datetime | None:
    """Parse a stored timestamp into an aware UTC datetime."""

    if not value:
        return None

    try:
        if isinstance(value, str):
            value = value.replace("Z", "+00:00")
            parsed = datetime.fromisoformat(value)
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


def _get_trial_end(trial_start: str | datetime | None) -> datetime | None:
    """Return the exact 7-day trial end timestamp."""

    signup_date = _parse_datetime(trial_start)
    if signup_date is None:
        return None

    return signup_date + timedelta(days=TRIAL_DAYS)


def _is_in_trial(trial_start: str | datetime | None) -> bool:
    """Check if user is within the exact 7-day trial period."""

    trial_end = _get_trial_end(trial_start)
    if trial_end is None:
        return False

    return datetime.now(timezone.utc) < trial_end


def _get_trial_days_left(trial_start: str | datetime | None) -> int:
    """Get whole calendar-like days remaining, rounded up from exact seconds."""

    trial_end = _get_trial_end(trial_start)
    if trial_end is None:
        return 0

    remaining_seconds = (
        trial_end - datetime.now(timezone.utc)
    ).total_seconds()

    return max(0, math.ceil(remaining_seconds / 86400))


# ─────────────────────────────────────────────
# CHECK USAGE
# ─────────────────────────────────────────────

def check_usage_limit(user_id: str) -> dict[str, Any]:
    """
    Check if user can run analysis.

    Trial logic:
    - New user (< 7 days) → full Pro access, no card needed
    - Trial expired + free plan → fully locked until a paid plan is active
    - Paid plan → plan limits apply

    NOTE:
    This is an internal helper. The caller is responsible for obtaining
    user_id from the authenticated request context.
    """

    try:
        sb = _supabase()

        resp = (
            sb.table("usage")
            .select("*")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )

        rows = resp.data or []

        # Single initialization path: if no usage row exists, create it once
        # using the Supabase Auth account creation timestamp when available.
        # The rest of this function then evaluates the persisted row normally,
        # so init-user and check_usage_limit cannot choose different trial starts.
        if not rows:
            row, _ = _ensure_usage_row(sb, user_id)
        else:
            row = rows[0]

        plan = row.get("plan", "free")
        used = row.get("analyses_used", 0)

        trial_start = (
            row.get("trial_start")
            or row.get("created_at")
        )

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

        # Paid plan → ignore trial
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

        # Free plan but still in trial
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
                "trial_ends_at": (
                    trial_end.isoformat()
                    if trial_end is not None
                    else None
                ),
                "server_now": now.isoformat(),
                "trial_expired": False,
                "product_locked": False,
                "message": (
                    f"🎉 {days_left} days left in your free trial!"
                    if days_left > 1
                    else "⏰ Last day of your free trial!"
                ),
            }

        # Trial expired — FULL LOCK.
        # Do not allow any further analyses, even if the legacy usage row
        # still contains unused free-tier credits. The product requirement
        # is that access ends at the 7-day trial boundary until the user pays.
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
            "trial_ends_at": (
                trial_end.isoformat()
                if trial_end is not None
                else None
            ),
            "server_now": now.isoformat(),
            "trial_expired": True,
            "product_locked": True,
            "message": (
                "Your free trial has ended. Choose a paid plan to continue."
            ),
        }

    except Exception as exc:
        # Access control must fail closed. A billing lookup failure must
        # never become an accidental free pass to protected functionality.
        logger.exception("Usage check failed — denying access: %s", exc)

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
    """Execute a boolean Supabase RPC and normalize its response."""
    response = sb.rpc(
        function_name,
        params,
    ).execute()

    data = response.data

    if isinstance(data, bool):
        return data

    if isinstance(data, list) and data:
        first = data[0]
        if isinstance(first, dict):
            return bool(next(iter(first.values()), False))
        return bool(first)

    return bool(data)


def increment_usage(
    user_id: str,
    max_allowed: int,
) -> bool:
    """
    Atomically reserve one analysis slot.

    The database increments usage only while the authenticated user's
    persisted counter remains below the authoritative limit.
    Any database/RPC failure fails closed.
    """
    if max_allowed <= 0:
        return False

    try:
        sb = _supabase()
        return _rpc_bool(
            sb,
            "consume_analysis_slot",
            {
                "target_user_id": user_id,
                "max_allowed": max_allowed,
            },
        )
    except Exception as exc:
        logger.exception(
            "Atomic usage reservation failed for user=%s: %s",
            user_id,
            exc,
        )
        return False


def release_analysis_slot(user_id: str) -> bool:
    """
    Return one reserved analysis slot after an analysis failure.
    """
    try:
        sb = _supabase()
        return _rpc_bool(
            sb,
            "release_analysis_slot",
            {
                "target_user_id": user_id,
            },
        )
    except Exception as exc:
        logger.exception(
            "Atomic usage release failed for user=%s: %s",
            user_id,
            exc,
        )
        return False

# ─────────────────────────────────────────────
# CREATE CHECKOUT
# ─────────────────────────────────────────────

@router.post("/create-checkout")
async def create_checkout(
    request: Request,
    current_user_id: str = Depends(get_current_user_id),
):
    """
    Create a Lemon Squeezy checkout for the authenticated user.

    Body:
        {
            "plan": "starter" | "pro",
            "email": optional
        }

    Security:
    - user_id is derived from the authenticated Supabase token.
    - Any client-supplied user_id is ignored.
    - Email is also derived from the authenticated Supabase account
      when available.
    """

    body = await request.json()

    user_id = current_user_id

    plan = str(
        body.get("plan", "starter")
    ).strip().lower()

    # Lemon Squeezy affiliate tracking ID captured by the frontend.
    # It is passed through to the generated checkout as the required
    # `aff_ref` query parameter so backend-created checkouts retain
    # affiliate attribution.
    affiliate_tracking_id = str(
        body.get("affiliate_tracking_id", "")
    ).strip()

    if affiliate_tracking_id and len(affiliate_tracking_id) > 128:
        raise HTTPException(
            status_code=400,
            detail="Invalid affiliate tracking ID",
        )

    if plan not in PLAN_CONFIG:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid plan: {plan}",
        )

    api_key = _get_ls_api_key()
    store_id = _get_store_id()
    test_mode = _get_ls_test_mode()

    variant_id = os.getenv(
        (
            "LEMONSQUEEZY_STARTER_ID"
            if plan == "starter"
            else "LEMONSQUEEZY_PRO_ID"
        ),
        "",
    )

    frontend_url = os.getenv(
        "FRONTEND_URL",
        "https://dataagentx.app",
    )

    if not variant_id:
        raise HTTPException(
            status_code=500,
            detail=(
                f"LEMONSQUEEZY_{plan.upper()}_ID "
                "not configured"
            ),
        )

    # Get the authenticated user's email from Supabase.
    # We intentionally do NOT trust a browser-supplied email.
    checkout_email = None

    try:
        from app.core.auth import get_current_user

        current_user = await get_current_user(request)

        authenticated_email = (
            current_user.get("email")
            if current_user
            else None
        )

        if authenticated_email:
            checkout_email = str(
                authenticated_email
            ).strip()

    except Exception:
        logger.warning(
            "Could not resolve authenticated email for checkout "
            "user=%s",
            user_id,
        )

    payload: dict[str, Any] = {
        "data": {
            "type": "checkouts",
            "attributes": {
                "store_id": int(store_id),
                "variant_id": int(variant_id),
                # Explicitly force the checkout into the intended
                # Lemon Squeezy environment instead of relying only on
                # account/UI state.
                "test_mode": test_mode,
                "checkout_data": {
                    "custom": {
                        "user_id": user_id,
                        "plan": plan,
                    }
                },
                "product_options": {
                    "redirect_url": (
                        f"{frontend_url}"
                        f"/dashboard?upgraded=true&plan={plan}"
                    ),
                },
            },
            "relationships": {
                "store": {
                    "data": {
                        "type": "stores",
                        "id": store_id,
                    }
                },
                "variant": {
                    "data": {
                        "type": "variants",
                        "id": variant_id,
                    }
                },
            },
        }
    }

    if checkout_email:
        payload["data"]["attributes"][
            "checkout_data"
        ]["email"] = checkout_email

    try:
        async with httpx.AsyncClient() as client:
            res = await client.post(
                "https://api.lemonsqueezy.com/v1/checkouts",
                headers={
                    "Authorization": (
                        f"Bearer {api_key}"
                    ),
                    "Accept": (
                        "application/vnd.api+json"
                    ),
                    "Content-Type": (
                        "application/vnd.api+json"
                    ),
                },
                json=payload,
                timeout=30,
            )

        if res.status_code not in (200, 201):
            logger.error(
                "LS checkout failed: %s %s",
                res.status_code,
                res.text,
            )

            raise HTTPException(
                status_code=500,
                detail=(
                    f"Checkout creation failed: "
                    f"{res.text}"
                ),
            )

        try:
            data = res.json()
            checkout_data = data["data"]
            checkout_attributes = checkout_data["attributes"]
            url = checkout_attributes["url"]
            checkout_id = str(checkout_data.get("id") or "")
            returned_test_mode = checkout_attributes.get("test_mode")

            # Backend-created Lemon Squeezy checkout URLs need the
            # affiliate tracking ID explicitly appended as `aff_ref`.
            if affiliate_tracking_id:
                separator = "&" if "?" in url else "?"
                url = (
                    f"{url}{separator}"
                    f"aff_ref={quote(affiliate_tracking_id, safe='')}"
                )
        except (ValueError, KeyError, TypeError) as exc:
            logger.exception(
                "Invalid Lemon Squeezy checkout response: %s",
                exc,
            )
            raise HTTPException(
                status_code=502,
                detail="Lemon Squeezy returned an invalid checkout response.",
            )

        # The API returns whether this checkout was actually created
        # in Test Mode. Refuse to continue if it does not match the
        # environment we explicitly requested.
        if returned_test_mode != test_mode:
            logger.error(
                "LS checkout mode mismatch: user=%s plan=%s "
                "requested_test_mode=%s returned_test_mode=%s "
                "checkout_id=%s store_id=%s variant_id=%s",
                user_id,
                plan,
                test_mode,
                returned_test_mode,
                checkout_id,
                store_id,
                variant_id,
            )

            raise HTTPException(
                status_code=500,
                detail=(
                    "Lemon Squeezy checkout environment mismatch. "
                    f"Requested test_mode={test_mode}, "
                    f"received test_mode={returned_test_mode}."
                ),
            )

        logger.info(
            "LS checkout created: user=%s plan=%s "
            "test_mode=%s checkout_id=%s store_id=%s variant_id=%s",
            user_id,
            plan,
            returned_test_mode,
            checkout_id or "<unknown>",
            store_id,
            variant_id,
        )

        return {
            "url": url,
            "test_mode": returned_test_mode,
        }

    except HTTPException:
        raise

    except httpx.HTTPError as exc:
        logger.exception(
            "LS API error"
        )

        raise HTTPException(
            status_code=500,
            detail=f"Lemon Squeezy API error: {exc}",
        )


# ─────────────────────────────────────────────
# REFERRAL COMMISSION CREATION
# ─────────────────────────────────────────────

async def _create_referral_commission(
    sb,
    *,
    user_id: str,
    plan: str,
    event: dict[str, Any],
    event_name: str,
) -> None:
    """
    Create a commission for a successful Lemon Squeezy
    subscription payment.

    Rules:
    - 30% commission by default, using partner configuration.
    - Commission is valid only while referral is eligible.
    - First successful payment converts referral and starts
      the 12-month commission eligibility window.
    - Duplicate webhook deliveries are ignored using
      provider_event_id.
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
                "No referral found for paying user=%s; "
                "no commission",
                user_id,
            )
            return

        referral = referrals[0]

        partner_id = referral.get("partner_id")
        referral_id = referral.get("id")

        if not partner_id or not referral_id:
            logger.warning(
                "Referral is missing partner_id/referral_id "
                "for user=%s",
                user_id,
            )
            return

        partner_response = (
            sb.table("partners")
            .select(
                "id, commission_percentage, "
                "commission_duration_months, status"
            )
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
            partner.get(
                "commission_percentage"
            )
            or 30
        )

        commission_duration_months = int(
            partner.get(
                "commission_duration_months"
            )
            or 12
        )

        data = event.get("data") or {}

        payment_id = str(
            data.get("id") or ""
        )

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

        existing_response = (
            sb.table("commissions")
            .select("id")
            .eq(
                "provider_event_id",
                provider_event_id,
            )
            .limit(1)
            .execute()
        )

        if existing_response.data:
            logger.info(
                "Commission already exists for "
                "provider event %s",
                provider_event_id,
            )
            return

        attributes = data.get("attributes") or {}

        currency = str(
            attributes.get("currency")
            or "USD"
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
            payment_amount = float(
                payment_amount
            )

        except (TypeError, ValueError):
            logger.error(
                "Invalid Lemon Squeezy payment amount=%r; "
                "commission not created: user=%s event=%s",
                payment_amount,
                user_id,
                provider_event_id,
            )
            return

        # Lemon Squeezy sends monetary amounts in the
        # smallest currency unit.
        payment_amount = round(
            payment_amount / 100,
            2,
        )

        commission_amount = round(
            payment_amount
            * commission_percentage
            / 100,
            2,
        )

        now = datetime.now(timezone.utc)

        eligibility_until_raw = referral.get(
            "commission_eligible_until"
        )

        if eligibility_until_raw:
            if isinstance(
                eligibility_until_raw,
                str,
            ):
                eligibility_until = datetime.fromisoformat(
                    eligibility_until_raw.replace(
                        "Z",
                        "+00:00",
                    )
                )
            else:
                eligibility_until = (
                    eligibility_until_raw
                )

            if eligibility_until.tzinfo is None:
                eligibility_until = (
                    eligibility_until.replace(
                        tzinfo=timezone.utc
                    )
                )

            if now > eligibility_until:
                logger.info(
                    "Referral commission window expired: "
                    "referral=%s",
                    referral_id,
                )
                return

        update_referral: dict[str, Any] = {}

        if not referral.get("converted_at"):
            update_referral[
                "converted_at"
            ] = now.isoformat()

            month = (
                now.month
                - 1
                + commission_duration_months
            )

            year = (
                now.year
                + month // 12
            )

            month = (
                month % 12
                + 1
            )

            import calendar

            day = min(
                now.day,
                calendar.monthrange(
                    year,
                    month,
                )[1],
            )

            eligibility_until = now.replace(
                year=year,
                month=month,
                day=day,
            )

            update_referral[
                "commission_eligible_until"
            ] = eligibility_until.isoformat()

        if referral.get("status") != "converted":
            update_referral["status"] = "converted"

        if update_referral:
            (
                sb.table("referrals")
                .update(update_referral)
                .eq("id", referral_id)
                .execute()
            )

        subscription_id = str(
            attributes.get(
                "subscription_id"
            )
            or ""
        )

        commission_row = {
            "partner_id": partner_id,
            "referred_user_id": user_id,
            "referral_id": referral_id,
            "subscription_id": (
                subscription_id
                or None
            ),
            "payment_id": payment_id,
            "provider_event_id": (
                provider_event_id
            ),
            "amount": commission_amount,
            "commission_percentage": (
                commission_percentage
            ),
            "currency": currency,
            "status": "pending",
            "earned_at": now.isoformat(),
        }

        try:
            (
                sb.table("commissions")
                .insert(commission_row)
                .execute()
            )

        except Exception as insert_error:
            error_text = str(
                insert_error
            ).lower()

            if (
                "duplicate" in error_text
                or "unique" in error_text
            ):
                logger.info(
                    "Duplicate commission prevented "
                    "for %s",
                    provider_event_id,
                )
                return

            raise

        logger.info(
            "💰 Commission created: partner=%s "
            "user=%s amount=%s %s percentage=%s event=%s",
            partner_id,
            user_id,
            commission_amount,
            currency,
            commission_percentage,
            provider_event_id,
        )

    except Exception:
        logger.exception(
            "Failed to create referral commission "
            "for user=%s",
            user_id,
        )
        raise


# ─────────────────────────────────────────────
# REFERRAL COMMISSION REVERSAL
# ─────────────────────────────────────────────

async def _reverse_referral_commission(
    sb,
    *,
    event: dict[str, Any],
    event_name: str,
) -> None:
    """
    Reverse the referral commission associated with a
    refunded Lemon Squeezy subscription invoice.

    Full refunds reverse the existing commission without
    deleting it.
    """

    if event_name != "subscription_payment_refunded":
        return

    try:
        data = event.get("data") or {}

        payment_id = str(
            data.get("id") or ""
        )

        if not payment_id:
            logger.warning(
                "Refund webhook missing subscription "
                "invoice ID; cannot reverse commission"
            )
            return

        attributes = data.get("attributes") or {}

        refund_status = str(
            attributes.get("status") or ""
        ).lower()

        refunded = (
            attributes.get("refunded")
            is True
        )

        if (
            refund_status != "refunded"
            and not refunded
        ):
            logger.info(
                "Refund event is not a full refund; "
                "no commission reversal: payment=%s "
                "status=%s",
                payment_id,
                refund_status,
            )
            return

        commission_response = (
            sb.table("commissions")
            .select(
                "id,amount,status,payment_id,reversed_at"
            )
            .eq(
                "payment_id",
                payment_id,
            )
            .limit(1)
            .execute()
        )

        commissions = (
            commission_response.data
            or []
        )

        if not commissions:
            logger.info(
                "No referral commission found "
                "for refunded payment=%s",
                payment_id,
            )
            return

        commission = commissions[0]

        if commission.get("status") == "reversed":
            logger.info(
                "Commission already reversed: "
                "payment=%s commission=%s",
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
            .eq(
                "id",
                commission["id"],
            )
            .execute()
        )

        logger.info(
            "↩️ Commission reversed: commission=%s "
            "payment=%s amount=%s",
            commission.get("id"),
            payment_id,
            commission.get("amount"),
        )

    except Exception:
        logger.exception(
            "Failed to reverse referral commission "
            "for payment=%s",
            event.get("data", {}).get("id"),
        )
        raise


# ─────────────────────────────────────────────
# LEMON SQUEEZY WEBHOOK
# ─────────────────────────────────────────────

@router.post("/webhook")
async def lemonsqueezy_webhook(
    request: Request,
):
    webhook_secret = os.getenv(
        "LEMONSQUEEZY_WEBHOOK_SECRET",
        "",
    )

    payload = await request.body()

    sig_header = request.headers.get(
        "X-Signature",
        "",
    )

    # Fail closed.
    if not webhook_secret:
        logger.error(
            "LEMONSQUEEZY_WEBHOOK_SECRET "
            "is not configured"
        )

        raise HTTPException(
            status_code=500,
            detail="Webhook security is not configured",
        )

    if not sig_header:
        logger.warning(
            "Missing LS webhook signature"
        )

        raise HTTPException(
            status_code=400,
            detail="Missing signature",
        )

    calculated = hmac.new(
        webhook_secret.encode("utf-8"),
        payload,
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(
        calculated,
        sig_header,
    ):
        logger.warning(
            "Invalid LS webhook signature"
        )

        raise HTTPException(
            status_code=400,
            detail="Invalid signature",
        )

    try:
        event = json.loads(payload)

    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Invalid payload",
        )

    event_name = (
        event.get("meta", {})
        .get("event_name", "")
    )

    custom = (
        event.get("meta", {})
        .get("custom_data", {})
        or {}
    )

    user_id = str(
        custom.get("user_id", "")
    )

    plan = str(
        custom.get("plan", "starter")
    )

    logger.info(
        "LS webhook: %s user=%s plan=%s",
        event_name,
        user_id,
        plan,
    )

    sb = _supabase()

    # Successful subscription payment
    # → create referral commission.
    if event_name == "subscription_payment_success":
        try:
            await _create_referral_commission(
                sb,
                user_id=user_id,
                plan=plan,
                event=event,
                event_name=event_name,
            )
        except Exception:
            # A referral accounting failure must never prevent a valid
            # customer payment from activating the paid plan.
            logger.exception(
                "Referral commission creation failed; "
                "continuing paid-plan activation: user=%s event=%s",
                user_id,
                event_name,
            )

    # Refunded subscription payment
    # → reverse existing commission.
    if event_name == "subscription_payment_refunded":
        await _reverse_referral_commission(
            sb,
            event=event,
            event_name=event_name,
        )

    # Payment success → activate paid plan and, for a new billing
    # period, reset the monthly analysis quota exactly once.
    if event_name in (
        "order_created",
        "subscription_created",
        "subscription_payment_success",
    ):
        if user_id and plan in PLAN_CONFIG:
            limit = PLAN_CONFIG[plan][
                "analyses_limit"
            ]

            try:
                data = event.get("data") or {}
                attributes = data.get("attributes") or {}

                customer_id = str(
                    data.get("relationships", {})
                    .get("customer", {})
                    .get("data", {})
                    .get("id", "")
                )

                if event_name == "subscription_payment_success":
                    invoice_id = str(
                        data.get("id") or ""
                    )
                    billing_reason = str(
                        attributes.get("billing_reason") or ""
                    ).strip().lower()

                    if invoice_id:
                        (
                            sb.rpc(
                                "apply_billing_payment",
                                {
                                    "target_user_id": user_id,
                                    "target_plan": plan,
                                    "target_limit": limit,
                                    "target_customer_id": customer_id,
                                    "target_invoice_id": invoice_id,
                                    "target_billing_reason": billing_reason,
                                },
                            )
                            .execute()
                        )

                        logger.info(
                            "✅ Billing payment applied: user=%s "
                            "plan=%s reason=%s invoice=%s",
                            user_id,
                            plan,
                            billing_reason,
                            invoice_id,
                        )
                    else:
                        logger.error(
                            "Payment-success webhook missing invoice ID; "
                            "paid plan state not reset: user=%s",
                            user_id,
                        )

                        (
                            sb.table("usage")
                            .upsert(
                                {
                                    "user_id": user_id,
                                    "plan": plan,
                                    "analyses_limit": limit,
                                    "stripe_customer_id": customer_id,
                                },
                                on_conflict="user_id",
                            )
                            .execute()
                        )

                else:
                    (
                        sb.table("usage")
                        .upsert(
                            {
                                "user_id": user_id,
                                "plan": plan,
                                "analyses_limit": limit,
                                "stripe_customer_id": customer_id,
                            },
                            on_conflict="user_id",
                        )
                        .execute()
                    )

                logger.info(
                    "✅ Paid plan state updated: user=%s plan=%s",
                    user_id,
                    plan,
                )

            except Exception:
                logger.exception(
                    "Failed to update paid plan state for user %s",
                    user_id,
                )

    # Subscription cancelled/expired
    # → stop future referral commissions.
    # A cancelled subscription keeps paid access until
    # the end of the current billing period.
    elif event_name in (
        "subscription_cancelled",
        "subscription_expired",
    ):
        if user_id:
            # Only an actual expiration removes paid access.
            # Cancellation means the subscription is ending,
            # but the customer remains entitled until expiry.
            if event_name == "subscription_expired":
                try:
                    (
                        sb.table("usage")
                        .update({
                            "plan": "free",
                            "analyses_limit": 3,
                            "analyses_used": 0,
                        })
                        .eq(
                            "user_id",
                            user_id,
                        )
                        .execute()
                    )

                    logger.info(
                        "Downgraded to free after expiration: "
                        "user=%s",
                        user_id,
                    )

                except Exception:
                    logger.exception(
                        "Failed to downgrade user %s",
                        user_id,
                    )
            else:
                logger.info(
                    "Subscription cancelled; keeping paid "
                    "access until expiration: user=%s",
                    user_id,
                )

            # Stop future referral commissions.
            try:
                now = datetime.now(
                    timezone.utc
                )

                referral_response = (
                    sb.table("referrals")
                    .select(
                        "id, commission_eligible_until"
                    )
                    .eq(
                        "referred_user_id",
                        user_id,
                    )
                    .limit(1)
                    .execute()
                )

                referrals = (
                    referral_response.data
                    or []
                )

                if referrals:
                    referral = referrals[0]

                    eligibility_until_raw = (
                        referral.get(
                            "commission_eligible_until"
                        )
                    )

                    if eligibility_until_raw:
                        if isinstance(
                            eligibility_until_raw,
                            str,
                        ):
                            eligibility_until = (
                                datetime.fromisoformat(
                                    eligibility_until_raw.replace(
                                        "Z",
                                        "+00:00",
                                    )
                                )
                            )
                        else:
                            eligibility_until = (
                                eligibility_until_raw
                            )

                        if eligibility_until.tzinfo is None:
                            eligibility_until = (
                                eligibility_until.replace(
                                    tzinfo=timezone.utc
                                )
                            )

                        if now < eligibility_until:
                            (
                                sb.table("referrals")
                                .update({
                                    "commission_eligible_until":
                                        now.isoformat(),
                                })
                                .eq(
                                    "id",
                                    referral["id"],
                                )
                                .execute()
                            )

                            logger.info(
                                "Referral commissions stopped: "
                                "user=%s referral=%s",
                                user_id,
                                referral["id"],
                            )

                        else:
                            logger.info(
                                "Referral commission window "
                                "already expired: user=%s "
                                "referral=%s",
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
                        "No referral found to stop commissions: "
                        "user=%s",
                        user_id,
                    )

            except Exception:
                logger.exception(
                    "Failed to stop referral commissions "
                    "for user=%s",
                    user_id,
                )

    return JSONResponse(
        {"received": True}
    )


# ─────────────────────────────────────────────
# ADMIN BUSINESS METRICS
# ─────────────────────────────────────────────

@router.get("/admin/metrics")
async def get_admin_metrics(
    admin=Depends(require_admin),
):
    """
    Return live business metrics for the internal Admin dashboard.

    Metrics are derived from the usage table.

    Historical gross revenue is intentionally not reported here
    because the current database does not maintain a complete
    payment ledger. MRR is the reliable current run-rate metric.
    """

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
                .range(
                    offset,
                    offset + page_size - 1,
                )
                .execute()
            )

            page_rows = (
                response.data
                or []
            )

            rows.extend(page_rows)

            if len(page_rows) < page_size:
                break

            offset += page_size

            if offset > 1_000_000:
                logger.error(
                    "Admin metrics pagination exceeded "
                    "safety limit"
                )
                break

        now = datetime.now(timezone.utc)

        cutoff_7d = (
            now - timedelta(days=7)
        )

        cutoff_30d = (
            now - timedelta(days=30)
        )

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
            admin_response = (
                sb.table("admin_users")
                .select("user_id")
                .execute()
            )

            admin_user_ids = {
                str(admin_row["user_id"])
                for admin_row in (admin_response.data or [])
                if admin_row.get("user_id")
            }
        except Exception:
            logger.exception(
                "Failed to load admin users for business metrics"
            )

        for row in rows:
            plan = str(
                row.get("plan")
                or "free"
            ).lower()

            is_admin_user = (
                str(row.get("user_id") or "")
                in admin_user_ids
            )

            is_test_account = bool(
                row.get("is_test_account", False)
            )

            is_business_customer = (
                not is_admin_user
                and not is_test_account
            )

            try:
                analyses_used += int(
                    row.get("analyses_used")
                    or 0
                )
            except (
                TypeError,
                ValueError,
            ):
                pass

            created_raw = row.get(
                "created_at"
            )

            created_at = None

            if created_raw:
                try:
                    if isinstance(
                        created_raw,
                        str,
                    ):
                        created_at = (
                            datetime.fromisoformat(
                                created_raw.replace(
                                    "Z",
                                    "+00:00",
                                )
                            )
                        )
                    else:
                        created_at = created_raw

                    if created_at.tzinfo is None:
                        created_at = (
                            created_at.replace(
                                tzinfo=timezone.utc
                            )
                        )

                except Exception:
                    created_at = None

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

            trial_start_raw = (
                row.get("trial_start")
                or row.get("created_at")
            )

            in_trial = False

            if trial_start_raw:
                try:
                    if isinstance(
                        trial_start_raw,
                        str,
                    ):
                        trial_start = (
                            datetime.fromisoformat(
                                trial_start_raw.replace(
                                    "Z",
                                    "+00:00",
                                )
                            )
                        )
                    else:
                        trial_start = (
                            trial_start_raw
                        )

                    if trial_start.tzinfo is None:
                        trial_start = (
                            trial_start.replace(
                                tzinfo=timezone.utc
                            )
                        )

                    in_trial = (
                        now
                        < trial_start
                        + timedelta(
                            days=TRIAL_DAYS
                        )
                    )

                except Exception:
                    in_trial = False

            if in_trial:
                trial_users += 1
            else:
                free_users += 1

        paying_customers = (
            starter_customers
            + pro_customers
        )

        current_mrr = round(
            starter_customers
            * PLAN_CONFIG["starter"]["amount"]
            + pro_customers
            * PLAN_CONFIG["pro"]["amount"],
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
        logger.exception(
            "Failed to load admin business metrics"
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to load admin business metrics",
        )


# ─────────────────────────────────────────────
# GET CURRENT USER USAGE
# ─────────────────────────────────────────────

@router.get("/usage")
async def get_usage(
    current_user_id: str = Depends(
        get_current_user_id
    ),
):
    """
    Return the authoritative usage/access state for the authenticated user.

    The trial decision is delegated to check_usage_limit() so there is only
    one time-based expiry calculation for the product.

    Security:
    - No user_id path parameter.
    - User identity comes from Supabase authentication.
    """

    user_id = current_user_id

    try:
        access = check_usage_limit(user_id)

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
        logger.exception(
            "Failed to get usage for %s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to get usage",
        )


# ─────────────────────────────────────────────
# CURRENT USER TRIAL STATUS
# ─────────────────────────────────────────────

@router.get("/trial")
async def get_trial_status(
    current_user_id: str = Depends(
        get_current_user_id
    ),
):
    """
    Return the authoritative trial/access state for the authenticated user.

    Security:
    - No user_id path parameter.
    - User identity comes from Supabase authentication.
    """

    user_id = current_user_id

    try:
        access = check_usage_limit(user_id)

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
        logger.exception(
            "Trial status failed for %s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to get trial status",
        )
