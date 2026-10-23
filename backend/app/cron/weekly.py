"""
app/cron/weekly.py

Weekly AI digest emails for Starter + Pro users.

Rules:
- Starter → latest CSV upload report
- Pro → latest Shopify sync report
- Free/trial → no weekly digest
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from app.core.supabase import get_supabase_admin
from app.routers.billing import check_usage_limit
from app.services.email import send_email
from app.services.email_templates import build_weekly_html

logger = logging.getLogger("dataagentx.weekly")


def _get_latest_report_for_plan(
    supabase,
    user_id: str,
    plan: str,
) -> dict[str, Any] | None:
    """
    Select the report source appropriate for the paid plan.

    Starter:
      latest CSV upload report.

    Pro:
      latest Shopify automatic sync report.
    """
    report_type = (
        "csv_upload"
        if plan == "starter"
        else "shopify_auto"
        if plan == "pro"
        else None
    )

    if not report_type:
        return None

    response = (
        supabase.table("reports")
        .select(
            "report_data, shop, report_type, created_at"
        )
        .eq("user_id", user_id)
        .eq("report_type", report_type)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )

    rows = response.data or []

    return rows[0] if rows else None


def _get_paid_plan(user_id: str) -> str | None:
    """
    Re-check the authoritative billing state immediately before sending
    the weekly digest.

    This protects against a subscription changing between the scheduler's
    initial paid-user query and the actual email send.
    """
    access = check_usage_limit(user_id)

    plan = str(
        access.get("plan") or ""
    ).lower()

    if plan in ("starter", "pro"):
        return plan

    return None


def weekly_monitor() -> None:
    """
    Weekly AI digest system.

    Starter:
      Weekly email based on the latest CSV upload report.

    Pro:
      Weekly email based on the latest Shopify sync report.

    Free/trial:
      No email.
    """
    try:
        supabase = get_supabase_admin()

        usage_response = (
            supabase.table("usage")
            .select("user_id, plan")
            .in_("plan", ["starter", "pro"])
            .execute()
        )

        paid_users = usage_response.data or []

        logger.info(
            "Weekly digest started for %d paid users",
            len(paid_users),
        )

        sent = 0
        skipped = 0

        for user_row in paid_users:
            user_id = str(
                user_row.get("user_id") or ""
            )

            initial_plan = str(
                user_row.get("plan") or ""
            ).lower()

            if not user_id or initial_plan not in (
                "starter",
                "pro",
            ):
                skipped += 1
                continue

            try:
                # Re-check current billing state so a user who was just
                # downgraded/cancelled is not emailed using stale plan data.
                plan = _get_paid_plan(
                    user_id
                )

                if not plan:
                    logger.info(
                        "Skipping non-paid user during weekly digest: %s",
                        user_id,
                    )
                    skipped += 1
                    continue

                # Get user email.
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

                if not user or not user.email:
                    logger.warning(
                        "Missing email for user %s",
                        user_id,
                    )
                    skipped += 1
                    continue

                email = str(
                    user.email
                ).strip()

                if not email:
                    skipped += 1
                    continue

                # Use the report source appropriate for the current plan.
                latest = _get_latest_report_for_plan(
                    supabase,
                    user_id,
                    plan,
                )

                if not latest:
                    logger.info(
                        "No %s report found for user %s; skipping weekly digest",
                        "CSV" if plan == "starter" else "Shopify",
                        user_id,
                    )
                    skipped += 1
                    continue

                report_data = (
                    latest.get("report_data")
                    or {}
                )

                shop = str(
                    latest.get("shop")
                    or "your store"
                )

                report_type = str(
                    latest.get("report_type")
                    or ""
                )

                # Defensive validation in case the database row changes
                # unexpectedly between queries.
                expected_type = (
                    "csv_upload"
                    if plan == "starter"
                    else "shopify_auto"
                )

                if report_type != expected_type:
                    logger.warning(
                        "Unexpected report type for weekly digest: "
                        "user=%s plan=%s report_type=%s",
                        user_id,
                        plan,
                        report_type,
                    )
                    skipped += 1
                    continue

                retention = (
                    report_data.get(
                        "retention_metrics"
                    )
                    or {}
                )

                overview = (
                    (
                        report_data.get(
                            "overview"
                        )
                        or {}
                    ).get(
                        "kpis"
                    )
                    or {}
                )

                health_score = float(
                    retention.get(
                        "customer_health_score",
                        0,
                    )
                    or 0
                )

                repeat_rate = float(
                    retention.get(
                        "repeat_customer_rate",
                        0,
                    )
                    or 0
                )

                high_risk_customers = int(
                    retention.get(
                        "high_risk_customers",
                        0,
                    )
                    or 0
                )

                revenue_forecast = float(
                    report_data.get(
                        "monthly_revenue_forecast",
                        0,
                    )
                    or 0
                )

                top_driver = str(
                    overview.get(
                        "top_driver",
                        "Seasonality",
                    )
                    or "Seasonality"
                )

                ai_summary = str(
                    report_data.get(
                        "ai_summary",
                        (
                            "Your weekly intelligence "
                            "report is ready."
                        ),
                    )
                    or ""
                )

                currency = str(
                    (
                        report_data.get(
                            "revenue"
                        )
                        or {}
                    ).get(
                        "currency",
                        "$",
                    )
                    or "$"
                )

                money_leaks = (
                    report_data.get(
                        "money_leaks"
                    )
                    or []
                )

                alerts = [
                    {
                        "severity": leak.get(
                            "severity",
                            "low",
                        ),
                        "title": leak.get(
                            "title",
                            "",
                        ),
                        "message": leak.get(
                            "message",
                            "",
                        ),
                    }
                    for leak in money_leaks[:4]
                ]

                display_name = (
                    shop
                    if shop != "upload"
                    else "Your Store"
                )

                html = build_weekly_html(
                    shop=display_name,
                    generated_at=(
                        datetime.now(
                            timezone.utc
                        ).strftime(
                            "%d %B %Y"
                        )
                    ),
                    health_score=health_score,
                    repeat_rate=repeat_rate,
                    high_risk_customers=high_risk_customers,
                    revenue_forecast=revenue_forecast,
                    top_driver=top_driver,
                    ai_summary=ai_summary,
                    alerts=alerts,
                    currency=currency,
                )

                email_result = send_email(
                    to_email=email,
                    subject=(
                        "📈 Weekly Store Intelligence — "
                        "DataAgent X"
                    ),
                    html_content=html,
                )

                email_id = (
                    email_result.get("id")
                    if isinstance(email_result, dict)
                    else None
                )

                if email_id:
                    logger.info(
                        "✅ Weekly digest accepted by Resend → %s "
                        "(plan=%s, type=%s, email_id=%s)",
                        email,
                        plan,
                        report_type,
                        email_id,
                    )
                    sent += 1
                else:
                    logger.error(
                        "Weekly digest was not accepted by Resend → %s "
                        "(plan=%s, type=%s)",
                        email,
                        plan,
                        report_type,
                    )
                    skipped += 1

            except Exception:
                logger.exception(
                    "Weekly digest failed for user=%s",
                    user_id,
                )
                skipped += 1

        logger.info(
            "Weekly digest completed — %d sent, %d skipped",
            sent,
            skipped,
        )

    except Exception:
        logger.exception(
            "Weekly monitor failed"
        )
