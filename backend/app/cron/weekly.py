"""
app/cron/weekly.py
Weekly AI digest emails for Starter + Pro users.

Fixed:
- Now loops ALL paid users (not just Shopify connected stores)
- Starter users get weekly email based on their latest CSV report
- Pro users get weekly email based on latest Shopify sync report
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
    
    Starter: weekly email based on latest CSV upload report
    Pro:     weekly email based on latest Shopify sync report
    Free:    no email
    """
    try:
        supabase = get_supabase_admin()

        # ── Get ALL paid users (Starter + Pro) ──
        # NOT just Shopify connected stores!
        usage_response = supabase.table("usage").select(
            "user_id, plan"
        ).in_("plan", ["starter", "pro"]).execute()

        paid_users = usage_response.data or []
        logger.info("Weekly digest started for %d paid users", len(paid_users))

        sent    = 0
        skipped = 0

        for user_row in paid_users:
            try:
                user_id = user_row.get("user_id")
                plan    = user_row.get("plan", "free")

                if not user_id:
                    skipped += 1
                    continue

                # ── Get user email ──
                user_response = supabase.auth.admin.get_user_by_id(user_id)
                user          = getattr(user_response, "user", None)

                if not user or not user.email:
                    logger.warning("Missing email for user %s", user_id)
                    skipped += 1
                    continue

                email = user.email

                # ── Get latest report (CSV or Shopify) ──
                report_response = supabase.table("reports").select(
                    "report_data, shop, report_type, created_at"
                ).eq("user_id", user_id).order(
                    "created_at", desc=True
                ).limit(1).execute()

                reports = report_response.data or []

                if not reports:
                    logger.warning("No reports found for user %s — skipping", user_id)
                    skipped += 1
                    continue

                latest      = reports[0]
                report_data = latest.get("report_data", {}) or {}
                shop        = latest.get("shop", "your store")
                report_type = latest.get("report_type", "csv_upload")

                # ── Extract KPIs ──
                retention = report_data.get("retention_metrics", {}) or {}
                overview  = (report_data.get("overview", {}) or {}).get("kpis", {}) or {}

                health_score        = float(retention.get("customer_health_score", 0) or 0)
                repeat_rate         = float(retention.get("repeat_customer_rate", 0) or 0)
                high_risk_customers = int(retention.get("high_risk_customers", 0) or 0)
                revenue_forecast    = float(report_data.get("monthly_revenue_forecast", 0) or 0)
                top_driver          = str(overview.get("top_driver", "Seasonality") or "Seasonality")
                ai_summary          = str(report_data.get("ai_summary", "Your weekly intelligence report is ready.") or "")
                currency            = str((report_data.get("revenue", {}) or {}).get("currency", "$"))

                # ── Build alerts from money leaks ──
                money_leaks = report_data.get("money_leaks", []) or []
                alerts = [
                    {
                        "severity": leak.get("severity", "low"),
                        "title":    leak.get("title", ""),
                        "message":  leak.get("message", ""),
                    }
                    for leak in money_leaks[:4]
                ]

                # ── Use store name or "CSV Upload" ──
                display_name = shop if shop != "upload" else "Your Store"

                # ── Build email HTML ──
                html = build_weekly_html(
                    shop=display_name,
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

                # ── Send email ──
                send_email(
                    to_email=email,
                    subject=f"📈 Weekly Store Intelligence — DataAgent X",
                    html_content=html,
                )

                logger.info(
                    "✅ Weekly digest sent → %s (plan=%s, type=%s)",
                    email, plan, report_type
                )
                sent += 1

            except Exception as exc:
                logger.exception("Weekly digest failed for user %s: %s", user_row, exc)
                skipped += 1
                continue

        logger.info(
            "Weekly digest completed — %d sent, %d skipped",
            sent, skipped
        )

    except Exception as exc:
        logger.exception("Weekly monitor failed: %s", exc)
