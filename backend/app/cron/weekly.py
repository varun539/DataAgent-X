"""
app/cron/weekly.py
Weekly AI digest emails for Starter + Pro users.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from app.core.supabase import get_supabase_admin
from app.services.email import send_email
from app.services.email_templates import build_weekly_html

logger = logging.getLogger("dataagentx.weekly")


def weekly_monitor():
    """
    Weekly AI digest system.
    Starter + Pro users get weekly email every Monday.
    """
    try:
        supabase = get_supabase_admin()

        # Get all connected stores
        stores_response = supabase.table("shopify_connections").select(
            "shop, user_id"
        ).execute()

        stores = stores_response.data or []
        logger.info("Weekly digest started for %d stores", len(stores))

        for store in stores:
            try:
                shop    = store.get("shop")
                user_id = store.get("user_id")

                if not shop or not user_id:
                    continue

                # Check plan — skip free users
                try:
                    usage = supabase.table("usage").select(
                        "plan"
                    ).eq("user_id", user_id).limit(1).execute()
                    plan = (usage.data or [{}])[0].get("plan", "free")
                except Exception:
                    plan = "free"

                if plan == "free":
                    logger.info("Skipping weekly email for %s (free plan)", shop)
                    continue

                # Get user email
                user_response = supabase.auth.admin.get_user_by_id(user_id)
                user          = getattr(user_response, "user", None)

                if not user or not user.email:
                    logger.warning("Missing email for user %s", user_id)
                    continue

                email = user.email

                # Get latest report
                report_response = supabase.table("reports").select("*").eq(
                    "shop", shop
                ).order("created_at", desc=True).limit(1).execute()

                reports = report_response.data or []
                if not reports:
                    logger.warning("No reports found for %s", shop)
                    continue

                report_data = reports[0].get("report_data", {}) or {}
                retention   = report_data.get("retention_metrics", {}) or {}
                overview    = (report_data.get("overview", {}) or {}).get("kpis", {}) or {}

                # Extract KPIs
                health_score        = float(retention.get("customer_health_score", 0) or 0)
                repeat_rate         = float(retention.get("repeat_customer_rate", 0) or 0)
                high_risk_customers = int(retention.get("high_risk_customers", 0) or 0)
                revenue_forecast    = float(report_data.get("monthly_revenue_forecast", 0) or 0)
                top_driver          = str(overview.get("top_driver", "Seasonality") or "Seasonality")
                ai_summary          = str(report_data.get("ai_summary", "Your weekly intelligence report is ready.") or "")
                currency            = str((report_data.get("revenue", {}) or {}).get("currency", "$"))

                # Build alerts from money leaks
                money_leaks = report_data.get("money_leaks", []) or []
                alerts = [
                    {
                        "severity": leak.get("severity", "low"),
                        "title":    leak.get("title", ""),
                        "message":  leak.get("message", ""),
                    }
                    for leak in money_leaks[:4]
                ]

                # Build email HTML
                html = build_weekly_html(
                    shop=shop,
                    generated_at=datetime.now(timezone.utc).strftime("%d %B %Y"),
                    health_score=health_score,
                    repeat_rate=repeat_rate,
                    high_risk_customers=high_risk_customers,
                    revenue_forecast=revenue_forecast,
                    top_driver=top_driver,
                    ai_summary=ai_summary,
                    alerts=alerts,
                    currency=currency,
                )

                # Send email
                send_email(
                    to_email=email,
                    subject=f"📈 Weekly Store Intelligence — {shop}",
                    html_content=html,
                )

                logger.info("✅ Weekly digest sent → %s (plan=%s)", email, plan)

            except Exception as exc:
                logger.exception("Store digest failed for %s: %s", store, exc)
                continue

        logger.info("Weekly digest completed")

    except Exception as exc:
        logger.exception("Weekly monitor failed: %s", exc)
