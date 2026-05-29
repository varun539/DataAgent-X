"""
backend/app/cron/scheduler.py

Weekly auto-sync + daily churn alerts for DataAgent X.

Schedule:
  Free    → no emails, no auto-sync
  Starter → weekly email every Monday
  Pro     → daily churn alert + weekly email + auto Q&A
"""
from __future__ import annotations

import logging
import asyncio

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from app.core.supabase import get_supabase_admin

logger = logging.getLogger("dataagentx.scheduler")

_scheduler: AsyncIOScheduler | None = None

AUTO_QUESTIONS = [
    "Which product category drives most revenue?",
    "Which customers are at risk of churning?",
    "What will my revenue look like next month?",
    "What's my biggest growth opportunity right now?",
    "Which customers are most valuable?",
    "Where am I losing the most money?",
    "What should I fix first in my store?",
    "What's my biggest risk if I don't act?",
]


async def _generate_auto_qa(report_data: dict) -> list[dict]:
    """Auto-ask 8 key questions and return Q&A pairs."""
    from app.services.agent import chat_with_data

    qa_pairs = []
    history  = []

    for question in AUTO_QUESTIONS:
        try:
            answer = chat_with_data(
                message=question,
                chat_history=history,
                schema_profile=report_data.get("schema_profile", []),
                metrics={
                    "monthly_revenue_forecast": report_data.get("monthly_revenue_forecast"),
                    "average_order_value":      report_data.get("average_order_value"),
                    "predicted_churn_risk":     report_data.get("predicted_churn_risk"),
                    "repeat_customer_rate":     report_data.get("repeat_customer_rate"),
                    "customer_health_score":    report_data.get("customer_health_score"),
                    "currency":                 report_data.get("revenue", {}).get("currency", "$"),
                    "feature_importance":       report_data.get("feature_importance", []),
                    "product_breakdown":        report_data.get("product_breakdown", []),
                    "vip_customers":            report_data.get("customer_segments", {}).get("loyal", []),
                    "at_risk_customers":        report_data.get("customer_segments", {}).get("risky", []),
                    "money_leaks":              report_data.get("money_leaks", []),
                    "churn_insights":           report_data.get("churn_insights", []),
                    "ai_summary":               report_data.get("ai_summary", ""),
                },
                insights=report_data.get("ai_summary", ""),
            )

            qa_pairs.append({"question": question, "answer": answer})
            history.extend([
                {"role": "user",      "content": question},
                {"role": "assistant", "content": answer},
            ])
            logger.info("Auto Q&A: %s", question[:50])

        except Exception as exc:
            logger.error("Auto Q&A failed for '%s': %s", question[:40], exc)

    return qa_pairs


async def _run_weekly_sync():
    """Runs every Monday 2am UTC — syncs all Starter + Pro stores."""
    logger.info("=== Weekly Auto-Sync Started ===")

    try:
        from app.routers.shopify import _run_sync_pipeline, _create_sync_job
        from app.cron.weekly import weekly_monitor

        supabase = get_supabase_admin()
        result   = supabase.table("shopify_connections").select(
            "shop, access_token, user_id, sync_enabled"
        ).eq("sync_enabled", True).execute()

        stores  = result.data or []
        synced  = 0
        skipped = 0

        logger.info("Found %d stores to sync", len(stores))

        for store in stores:
            shop         = store.get("shop")
            access_token = store.get("access_token")
            user_id      = store.get("user_id")

            if not shop or not access_token or not user_id:
                skipped += 1
                continue

            # Check plan
            try:
                usage = supabase.table("usage").select(
                    "plan"
                ).eq("user_id", user_id).limit(1).execute()
                plan = (usage.data or [{}])[0].get("plan", "free")
            except Exception:
                plan = "free"

            if plan == "free":
                logger.info("Skipping %s (free plan)", shop)
                skipped += 1
                continue

            # Run full sync for Starter + Pro
            try:
                job_id = _create_sync_job(
                    shop=shop, user_id=user_id, sync_type="weekly_auto"
                )
                _run_sync_pipeline(job_id, shop, access_token, user_id)
                logger.info("✅ Weekly sync done: %s plan=%s", shop, plan)
                synced += 1

                # Pro only: Auto Q&A
                if plan == "pro":
                    try:
                        rep = supabase.table("reports").select(
                            "id, report_data"
                        ).eq("user_id", user_id).eq(
                            "shop", shop
                        ).order("created_at", desc=True).limit(1).execute()

                        reports = rep.data or []
                        if reports:
                            report_id   = reports[0]["id"]
                            report_data = reports[0].get("report_data", {})
                            qa_pairs    = await _generate_auto_qa(report_data)
                            report_data["auto_qa"] = qa_pairs
                            supabase.table("reports").update({
                                "report_data": report_data
                            }).eq("id", report_id).execute()
                            logger.info("✅ Auto Q&A done: %d questions for %s", len(qa_pairs), shop)
                    except Exception as exc:
                        logger.error("Auto Q&A failed for %s: %s", shop, exc)

            except Exception as exc:
                logger.error("❌ Weekly sync failed for %s: %s", shop, exc)
                skipped += 1

        logger.info("=== Weekly Sync Done: %d synced, %d skipped ===", synced, skipped)

        # Send weekly digest emails
        try:
            weekly_monitor()
            logger.info("✅ Weekly digest emails sent")
        except Exception as exc:
            logger.error("Weekly digest email failed: %s", exc)

    except Exception as exc:
        logger.exception("Weekly sync job crashed: %s", exc)


async def _run_daily_churn_alerts():
    """
    Runs every day 8am UTC.
    Pro users → send churn alert email if high risk customers detected.
    """
    logger.info("=== Daily Churn Alert Check Started ===")

    try:
        from app.services.email import send_churn_alert_email

        supabase = get_supabase_admin()

        # Get all Pro users
        result = supabase.table("usage").select(
            "user_id, plan"
        ).eq("plan", "pro").execute()

        pro_users = result.data or []
        logger.info("Found %d Pro users for daily churn check", len(pro_users))

        for user in pro_users:
            user_id = user.get("user_id")
            if not user_id:
                continue

            try:
                # Get user email
                user_resp = supabase.auth.admin.get_user_by_id(user_id)
                user_obj  = getattr(user_resp, "user", None)
                if not user_obj or not user_obj.email:
                    continue
                email = user_obj.email

                # Get latest report
                rep = supabase.table("reports").select(
                    "report_data, shop, created_at"
                ).eq("user_id", user_id).order(
                    "created_at", desc=True
                ).limit(1).execute()

                reports = rep.data or []
                if not reports:
                    continue

                report_data = reports[0].get("report_data", {})
                shop        = reports[0].get("shop", "your store")

                # Extract churn data
                churn_risk   = float(report_data.get("predicted_churn_risk", 0) or 0)
                risky        = (report_data.get("customer_segments") or {}).get("risky", []) or []
                high_risk    = [c for c in risky if (c.get("score") or 0) > 0.65]

                # Only send if there are high risk customers
                if not high_risk:
                    logger.info("No high risk customers for %s — skipping", shop)
                    continue

                # Send churn alert email
                send_churn_alert_email(
                    to_email=email,
                    shop=shop,
                    high_risk_customers=high_risk,
                    churn_risk=churn_risk,
                )

                logger.info(
                    "✅ Churn alert sent → %s (%d at-risk customers)",
                    email, len(high_risk)
                )

            except Exception as exc:
                logger.error("Daily churn alert failed for user %s: %s", user_id, exc)

        logger.info("=== Daily Churn Alert Check Done ===")

    except Exception as exc:
        logger.exception("Daily churn alert job crashed: %s", exc)


def start_scheduler() -> AsyncIOScheduler:
    """Start the APScheduler with weekly sync + daily churn alerts."""
    global _scheduler

    if _scheduler and _scheduler.running:
        logger.info("Scheduler already running")
        return _scheduler

    _scheduler = AsyncIOScheduler(timezone="UTC")

    # Weekly sync — every Monday 2am UTC
    _scheduler.add_job(
        _run_weekly_sync,
        trigger=CronTrigger(day_of_week="mon", hour=2, minute=0),
        id="weekly_sync",
        name="Weekly Auto-Sync",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # Daily churn alerts — every day 8am UTC (Pro users only)
    _scheduler.add_job(
        _run_daily_churn_alerts,
        trigger=CronTrigger(hour=8, minute=0),
        id="daily_churn_alerts",
        name="Daily Churn Alerts",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    _scheduler.start()
    logger.info(
        "Scheduler started — Weekly: Mon 2am UTC | Daily alerts: 8am UTC"
    )
    return _scheduler


def stop_scheduler():
    """Gracefully stop the scheduler."""
    global _scheduler
    if _scheduler and _scheduler.running:
        _scheduler.shutdown(wait=False)
        logger.info("Scheduler stopped")
