"""
app/routers/alerts.py

Production weekly digest.
- Protected admin-only trigger
- Sends Resend emails for eligible active merchants
- Scopes reports to the merchant's authenticated ownership record
"""

from __future__ import annotations

import logging
import os
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import require_admin
from app.core.supabase import get_supabase_admin
from app.routers.billing import check_usage_limit
from app.services.email import send_email
from app.services.email_templates import build_weekly_html

router = APIRouter()
logger = logging.getLogger("dataagentx.alerts")


def _merchant_can_receive_digest(user_id: str) -> bool:
    """
    Return whether the merchant still has product access.

    Important:
    - Active trial users can receive the digest.
    - Starter/Pro users can receive the digest even if their analysis
      quota is exhausted.
    - Expired unpaid users must not receive product-access emails.
    - Billing verification failures fail closed.
    """
    access = check_usage_limit(user_id)

    if access.get("trial_expired") is True:
        return False

    if access.get("plan") == "unknown":
        return False

    return True


def _get_dashboard_url() -> str:
    return os.getenv(
        "FRONTEND_URL",
        "https://dataagentx.app",
    ).rstrip("/")


@router.post("/weekly-digest")
async def weekly_digest(
    admin=Depends(require_admin),
):
    """
    Send weekly email to eligible active merchants.

    This route is intentionally admin-only so an unauthenticated caller
    cannot trigger a broadcast of merchant emails.
    """
    try:
        supabase = get_supabase_admin()
        dashboard_url = _get_dashboard_url()

        # Get merchants who enabled sync and have an email.
        # Keep user_id because every subsequent DB read must be scoped
        # to the same merchant account.
        result = (
            supabase.table("shopify_connections")
            .select(
                "user_id,shop,email,sync_enabled"
            )
            .eq("sync_enabled", True)
            .not_.is_("email", "null")
            .execute()
        )

        merchants = result.data or []

        sent = 0
        failed = 0
        skipped = 0

        for merchant in merchants:
            user_id = str(
                merchant.get("user_id") or ""
            )
            shop = str(
                merchant.get("shop") or ""
            ).strip()
            email = str(
                merchant.get("email") or ""
            ).strip()

            if not user_id or not shop or not email:
                skipped += 1
                continue

            # Expired free users are fully locked and should no longer
            # receive active-product weekly intelligence emails.
            try:
                if not _merchant_can_receive_digest(user_id):
                    logger.info(
                        "Skipping weekly digest for locked merchant: "
                        "user=%s shop=%s",
                        user_id,
                        shop,
                    )
                    skipped += 1
                    continue
            except Exception:
                logger.exception(
                    "Access check failed for digest: user=%s shop=%s",
                    user_id,
                    shop,
                )
                skipped += 1
                continue

            # Critical ownership boundary:
            # never fetch a report merely by shop name.
            rep_res = (
                supabase.table("reports")
                .select("report_data")
                .eq("user_id", user_id)
                .eq("shop", shop)
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )

            if not rep_res.data:
                logger.warning(
                    "No report found for user=%s shop=%s; skipping email",
                    user_id,
                    shop,
                )
                skipped += 1
                continue

            report = (
                rep_res.data[0].get("report_data")
                or {}
            )

            try:
                html = build_weekly_html(
                    report,
                    shop,
                    dashboard_url,
                )

                send_email(
                    to=email,
                    subject=f"📊 Weekly Intelligence — {shop}",
                    html=html,
                )

                sent += 1

                logger.info(
                    "Digest sent: user=%s shop=%s email=%s",
                    user_id,
                    shop,
                    email,
                )

            except Exception:
                failed += 1
                logger.exception(
                    "Failed sending digest: user=%s shop=%s",
                    user_id,
                    shop,
                )

        return {
            "status": "success",
            "sent": sent,
            "failed": failed,
            "skipped": skipped,
            "total_merchants": len(merchants),
            "admin_user_id": admin.get("id"),
        }

    except HTTPException:
        raise

    except Exception:
        logger.exception("Weekly digest crashed")
        raise HTTPException(
            status_code=500,
            detail="Digest failed.",
        )


@router.post("/test-email")
async def test_email(
    email: str,
    shop: str = "your-store.myshopify.com",
    admin=Depends(require_admin),
):
    """
    Send a test email.

    Admin-only so this endpoint cannot be abused as a public
    email-sending proxy.
    """
    email = email.strip()
    shop = shop.strip().lower()

    if not email:
        raise HTTPException(
            status_code=400,
            detail="Email is required.",
        )

    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(
            status_code=400,
            detail="Invalid email address.",
        )

    dashboard_url = _get_dashboard_url()

    dummy_report: dict[str, Any] = {
        "ai_summary": (
            "This is a test email from DataAgent X. "
            "Your revenue is trending up 12% this week."
        ),
        "monthly_revenue_forecast": 125000,
        "average_order_value": 2450,
        "predicted_churn_risk": 8.5,
        "repeat_customer_rate": 34.2,
        "money_leaks": [
            {
                "severity": "medium",
                "title": "Discount Dependency",
                "message": (
                    "Heavy reliance on discount codes detected."
                ),
            }
        ],
        "customer_segments": {
            "risky": [
                {
                    "id": "CUST_001",
                    "score": 0.82,
                    "reason": "45 days inactive",
                }
            ]
        },
    }

    try:
        html = build_weekly_html(
            dummy_report,
            shop,
            dashboard_url,
        )

        result = send_email(
            email,
            "📊 Test — DataAgent X Weekly Digest",
            html,
        )

        logger.info(
            "Test email sent by admin=%s to=%s shop=%s",
            admin.get("id"),
            email,
            shop,
        )

        return {
            "status": "sent",
            "resend_id": (
                result.get("id")
                if isinstance(result, dict)
                else None
            ),
        }

    except Exception:
        logger.exception(
            "Test email failed: admin=%s recipient=%s",
            admin.get("id"),
            email,
        )
        raise HTTPException(
            status_code=500,
            detail="Test email failed.",
        )
