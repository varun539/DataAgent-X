"""
app/routers/alerts.py
Production weekly digest. Pulls reports from DB, sends Resend emails.
"""
from __future__ import annotations

import logging
import os

from fastapi import APIRouter, HTTPException

from app.core.supabase import get_supabase_admin
# ✅ Fix
from app.services.email import send_email
from app.services.email_templates import build_weekly_html




router = APIRouter()
logger = logging.getLogger("dataagentx.alerts")


@router.post("/weekly-digest")
async def weekly_digest():
    """
    Send weekly email to every active merchant.
    Call this from your cron job every Monday 09:00.
    """
    try:
        supabase = get_supabase_admin()
        dashboard_url = os.getenv("FRONTEND_URL", "https://your-app.vercel.app")

        # Get merchants who enabled sync AND have an email
        result = supabase.table("shopify_connections").select("*").eq("sync_enabled", True).not_.is_("email", "null").execute()
        merchants = result.data or []

        sent = 0
        failed = 0

        for m in merchants:
            shop = m["shop"]
            email = m.get("email")
            if not email:
                continue

            # Fetch their latest report
            rep_res = (
                supabase.table("reports")
                .select("report_data")
                .eq("shop", shop)
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )

            if not rep_res.data:
                logger.warning(f"No report found for {shop}, skipping email")
                continue

            report = rep_res.data[0]["report_data"]

            try:
                html = build_weekly_html(report, shop, dashboard_url)
                send_email(
                    to=email,
                    subject=f"📊 Weekly Intelligence — {shop}",
                    html=html,
                )
                sent += 1
                logger.info(f"Digest sent to {email} for {shop}")
            except Exception as exc:
                logger.error(f"Failed sending to {email}: {exc}")
                failed += 1

        return {
            "status": "success",
            "sent": sent,
            "failed": failed,
            "total_merchants": len(merchants),
        }

    except Exception as exc:
        logger.error(f"Weekly digest crashed: {exc}", exc_info=True)
        raise HTTPException(500, f"Digest failed: {exc}")


@router.post("/test-email")
async def test_email(email: str, shop: str = "your-store.myshopify.com"):
    """
    Send a test email to yourself to verify Resend is working.
    """
    try:
        dashboard_url = os.getenv("FRONTEND_URL", "https://your-app.vercel.app")
        dummy_report = {
            "ai_summary": "This is a test email from DataAgent X. Your revenue is trending up 12% this week.",
            "monthly_revenue_forecast": 125000,
            "average_order_value": 2450,
            "predicted_churn_risk": 8.5,
            "repeat_customer_rate": 34.2,
            "money_leaks": [
                {"severity": "medium", "title": "Discount Dependency", "message": "Heavy reliance on discount codes detected."}
            ],
            "customer_segments": {
                "risky": [{"id": "CUST_001", "score": 0.82, "reason": "45 days inactive"}]
            }
        }
        html = build_weekly_html(dummy_report, shop, dashboard_url)
        result = send_email(email, "📊 Test — DataAgent X Weekly Digest", html)
        return {"status": "sent", "resend_id": result.get("id")}
    except Exception as exc:
        raise HTTPException(500, f"Test email failed: {exc}")
