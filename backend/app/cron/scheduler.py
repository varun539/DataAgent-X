"""
backend/app/scheduler.py

Weekly auto-sync scheduler for DataAgent X.

Schedule:
  Free    → no auto-sync
  Starter → every Monday at 2am UTC
  Pro     → every Monday at 2am UTC + daily stats email
"""
from __future__ import annotations

import logging
import os

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from supabase import create_client

logger = logging.getLogger("dataagentx.scheduler")

_scheduler: AsyncIOScheduler | None = None


def _get_supabase_admin():
    url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY")
    return create_client(url, key)


async def _run_weekly_sync():
    """Runs every Monday 2am UTC — syncs all Starter + Pro stores."""
    logger.info("=== Weekly Auto-Sync Started ===")

    try:
        from app.routers.shopify import _run_sync_pipeline, _create_sync_job

        supabase = _get_supabase_admin()

        # Get all stores with sync enabled
        result = supabase.table("shopify_connections").select(
            "shop, access_token, user_id, sync_enabled"
        ).eq("sync_enabled", True).execute()

        stores = result.data or []
        logger.info("Found %d stores to sync", len(stores))

        synced  = 0
        skipped = 0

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

            # Free plan → skip auto-sync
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
            except Exception as exc:
                logger.error("❌ Weekly sync failed for %s: %s", shop, exc)
                skipped += 1

        logger.info(
            "=== Weekly Auto-Sync Done: %d synced, %d skipped ===",
            synced, skipped
        )

    except Exception as exc:
        logger.exception("Weekly sync job crashed: %s", exc)


async def _run_daily_stats():
    """Runs every day 8am UTC — logs quick stats for Pro users.
    Email via Resend will be added in next sprint.
    """
    logger.info("=== Daily Stats Check Started ===")

    try:
        supabase = _get_supabase_admin()

        # Get Pro users only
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

                # TODO: Send email via Resend
                # _send_daily_stats_email(user_id, shop, revenue, churn, health)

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

    # Daily stats — every day 8am UTC (Pro users)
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
