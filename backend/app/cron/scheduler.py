"""
backend/app/cron/scheduler.py

Weekly auto-sync scheduler for DataAgent X.

Schedule:
  Free    → no auto-sync
  Starter → every Monday at 2am UTC + weekly email
  Pro     → every Monday at 2am UTC + auto Q&A + weekly email
"""
from __future__ import annotations

import logging
import asyncio

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from app.core.supabase import get_supabase_admin

logger = logging.getLogger("dataagentx.scheduler")

_scheduler: AsyncIOScheduler | None = None

# ── Auto Q&A questions for Pro users ──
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
                    "category_impact":          report_data.get("category_impact", []),
                    "top_driver":               report_data.get("overview", {}).get("kpis", {}).get("top_driver"),
                    "vip_customers":            report_data.get("customer_segments", {}).get("loyal", []),
                    "at_risk_customers":        report_data.get("customer_segments", {}).get("risky", []),
                    "customer_segments":        report_data.get("customer_segments", {}),
                    "money_leaks":              report_data.get("money_leaks", []),
                    "predictions":              report_data.get("forecast", []),
                    "churn_insights":           report_data.get("churn_insights", []),
                    "retention_actions":        report_data.get("retention_actions", []),
                    "industry":                 report_data.get("industry", ""),
                    "ai_summary":               report_data.get("ai_summary", ""),
                    "insights":                 report_data.get("insights", []),
                },
                insights=report_data.get("ai_summary", ""),
            )

            qa_pairs.append({
                "question": question,
                "answer":   answer,
            })

            # Add to history for context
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
        from app.services.email import send_email, build_weekly_html
        from app.cron.weekly import weekly_monitor

        supabase = get_supabase_admin()

        result = supabase.table("shopify_connections").select(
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

            # Check user plan
            try:
                usage = supabase.table("usage").select(
                    "plan"
                ).eq("user_id", user_id).limit(1).execute()
                plan = (usage.data or [{}])[0].get("plan", "free")
            except Exception:
                plan = "free"

            # Free plan → skip
            if plan == "free":
                logger.info("Skipping %s (free plan)", shop)
                skipped += 1
                continue

            # Starter + Pro → run full sync
            try:
                job_id = _create_sync_job(
                    shop=shop,
                    user_id=user_id,
                    sync_type="weekly_auto"
                )
                _run_sync_pipeline(job_id, shop, access_token, user_id)
                logger.info("✅ Weekly sync done: %s (plan=%s)", shop, plan)
                synced += 1

                # ── Pro only: Auto Q&A ──
                if plan == "pro":
                    try:
                        # Get latest report
                        rep = supabase.table("reports").select(
                            "id, report_data"
                        ).eq("user_id", user_id).eq(
                            "shop", shop
                        ).order(
                            "created_at", desc=True
                        ).limit(1).execute()

                        reports = rep.data or []
                        if reports:
                            report_id   = reports[0]["id"]
                            report_data = reports[0].get("report_data", {})

                            logger.info("Running auto Q&A for %s...", shop)
                            qa_pairs = await _generate_auto_qa(report_data)

                            # Save Q&A back to report
                            report_data["auto_qa"] = qa_pairs
                            supabase.table("reports").update({
                                "report_data": report_data
                            }).eq("id", report_id).execute()

                            logger.info(
                                "✅ Auto Q&A complete: %d questions for %s",
                                len(qa_pairs), shop
                            )

                    except Exception as exc:
                        logger.error("Auto Q&A failed for %s: %s", shop, exc)

            except Exception as exc:
                logger.error("❌ Weekly sync failed for %s: %s", shop, exc)
                skipped += 1

        logger.info(
            "=== Weekly Auto-Sync Done: %d synced, %d skipped ===",
            synced, skipped
        )

        # Send weekly digest emails
        try:
            weekly_monitor()
            logger.info("✅ Weekly digest emails sent")
        except Exception as exc:
            logger.error("Weekly digest email failed: %s", exc)

    except Exception as exc:
        logger.exception("Weekly sync job crashed: %s", exc)


async def _run_daily_stats():
    """Runs every day 8am UTC — logs quick stats for Pro users."""
    logger.info("=== Daily Stats Check Started ===")

    try:
        supabase = get_supabase_admin()

        result = supabase.table("usage").select(
            "user_id, plan"
        ).eq("plan", "pro").execute()

        pro_users = result.data or []
        logger.info("Found %d Pro users for daily stats", len(pro_users))

        for user in pro_users:
            user_id = user.get("user_id")
            if not user_id:
                continue

            try:
                report_result = supabase.table("reports").select(
                    "report_data, shop, created_at"
                ).eq("user_id", user_id).order(
                    "created_at", desc=True
                ).limit(1).execute()

                reports = report_result.data or []
                if not reports:
                    continue

                latest      = reports[0]
                report_data = latest.get("report_data", {})
                shop        = latest.get("shop", "your store")
                revenue     = report_data.get("monthly_revenue_forecast", 0)
                churn       = report_data.get("predicted_churn_risk", 0)
                health      = report_data.get("customer_health_score", 0)

                logger.info(
                    "Daily stats | user=%s shop=%s revenue=%.0f churn=%.1f%% health=%.1f%%",
                    user_id, shop, revenue, churn, health
                )

            except Exception as exc:
                logger.error("Daily stats failed for user %s: %s", user_id, exc)

        logger.info("=== Daily Stats Check Done ===")

    except Exception as exc:
        logger.exception("Daily stats job crashed: %s", exc)


def start_scheduler() -> AsyncIOScheduler:
    """Start the APScheduler with weekly + daily jobs."""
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

    # Daily stats — every day 8am UTC
    _scheduler.add_job(
        _run_daily_stats,
        trigger=CronTrigger(hour=8, minute=0),
        id="daily_stats",
        name="Daily Stats Check",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    _scheduler.start()
    logger.info("Scheduler started — Weekly: Mon 2am UTC | Daily stats: 8am UTC")
    return _scheduler


def stop_scheduler():
    """Gracefully stop the scheduler."""
    global _scheduler
    if _scheduler and _scheduler.running:
        _scheduler.shutdown(wait=False)
        logger.info("Scheduler stopped")
