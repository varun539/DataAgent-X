from __future__ import annotations

import logging
from datetime import datetime, timezone

from app.core.supabase import get_supabase_admin
from app.services.alerts import generate_alerts
from app.services.email import send_email
from app.services.email_templates import build_weekly_html

logger = logging.getLogger("dataagentx.weekly")


def weekly_monitor():
    """
    Weekly AI digest system.

    Flow:
    1. Fetch connected Shopify stores
    2. Fetch latest report for each store
    3. Generate alerts
    4. Build AI digest email
    5. Send founder email
    """

    try:

        supabase = get_supabase_admin()

        # ─────────────────────────────────────
        # GET CONNECTED STORES
        # ─────────────────────────────────────

        stores_response = (
            supabase
            .table("shopify_connections")
            .select(
                """
                shop,
                user_id
                """
            )
            .execute()
        )

        stores = stores_response.data or []

        logger.info(
            "Weekly digest started for %s stores",
            len(stores),
        )

        for store in stores:

            try:

                shop = store.get("shop")
                user_id = store.get("user_id")

                if not shop or not user_id:
                    continue

                # ─────────────────────────────────
                # GET USER EMAIL
                # ─────────────────────────────────

                user_response = (
                    supabase.auth.admin.get_user_by_id(
                        user_id
                    )
                )

                user = getattr(
                    user_response,
                    "user",
                    None,
                )

                if not user:
                    logger.warning(
                        "User not found: %s",
                        user_id,
                    )
                    continue

                email = user.email

                if not email:
                    logger.warning(
                        "Missing email for user %s",
                        user_id,
                    )
                    continue

                # ─────────────────────────────────
                # GET LATEST REPORT
                # ─────────────────────────────────

                report_response = (

                    supabase
                    .table("reports")
                    .select("*")
                    .eq("shop", shop)
                    .order(
                        "created_at",
                        desc=True,
                    )
                    .limit(1)
                    .execute()
                )

                reports = report_response.data or []

                if not reports:

                    logger.warning(
                        "No reports found for %s",
                        shop,
                    )

                    continue

                latest_report = reports[0]

                report_data = (
                    latest_report.get(
                        "report_data",
                        {},
                    )
                    or {}
                )

                # ─────────────────────────────────
                # GENERATE ALERTS
                # ─────────────────────────────────

                predictions = (
                    report_data.get(
                        "predictions",
                        []
                    )
                    or []
                )

                alerts = generate_alerts(
                    df=None,
                    target="revenue",
                    predictions=predictions,
                )

                # ─────────────────────────────────
                # KPI EXTRACTION
                # ─────────────────────────────────

                retention = (
                    report_data.get(
                        "retention_metrics",
                        {}
                    )
                    or {}
                )

                overview = (
                    report_data.get(
                        "overview",
                        {}
                    )
                    .get("kpis", {})
                    or {}
                )

                health_score = retention.get(
                    "customer_health_score",
                    0,
                )

                repeat_rate = retention.get(
                    "repeat_customer_rate",
                    0,
                )

                high_risk = retention.get(
                    "high_risk_customers",
                    0,
                )

                forecast = report_data.get(
                    "monthly_revenue_forecast",
                    0,
                )

                ai_summary = report_data.get(
                    "ai_summary",
                    "No AI summary available.",
                )

                top_driver = overview.get(
                    "top_driver",
                    "Unknown",
                )

                # ─────────────────────────────────
                # BUILD EMAIL HTML
                # ─────────────────────────────────

                html = build_weekly_html(

                    shop=shop,

                    generated_at=datetime.now(
                        timezone.utc
                    ).strftime(
                        "%d %B %Y"
                    ),

                    health_score=health_score,

                    repeat_rate=repeat_rate,

                    high_risk_customers=high_risk,

                    revenue_forecast=forecast,

                    top_driver=top_driver,

                    ai_summary=ai_summary,

                    alerts=alerts,
                )

                # ─────────────────────────────────
                # SEND EMAIL
                # ─────────────────────────────────

                send_email(

                    to_email=email,

                    subject=(
                        f"📈 Weekly AI Report — {shop}"
                    ),

                    html_content=html,
                )

                logger.info(
                    "Weekly digest sent → %s",
                    email,
                )

            except Exception as exc:

                logger.exception(
                    "Store digest failed for %s: %s",
                    store,
                    exc,
                )

                continue

        logger.info(
            "Weekly digest completed",
        )

    except Exception as exc:

        logger.exception(
            "Weekly monitor failed: %s",
            exc,
        )