"""
backend/app/cron/scheduler.py

Smart email scheduler for DataAgent X.

Schedule:
  Free    → no emails, no auto-sync
  Starter → weekly email every Monday (based on latest CSV report)
  Pro     → weekly email + smart churn alert + auto-sync + auto Q&A

Smart churn alert logic:
  - NOT daily spam
  - Only fires when NEW high-risk customers detected vs last week
  - Compares current report vs previous report
  - If no change → no email (no spam!)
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


def _get_high_risk_ids(report_data: dict) -> set:
    """Extract set of high-risk customer IDs from report."""
    risky = (report_data.get("customer_segments") or {}).get("risky", []) or []
    return {
        str(c.get("id") or c.get("customer_id", ""))
        for c in risky
        if (c.get("score") or 0) > 0.65
    }


async def _run_weekly_sync():
    """
    Runs every Monday 2am UTC.
    
    Pro users:
    → Auto-sync Shopify store
    → Run ML analysis
    → Auto Q&A
    → Smart churn alert (only if NEW risks detected)
    
    Starter users:
    → No sync (CSV only)
    → Weekly email sent separately via weekly_monitor()
    
    All paid users:
    → Weekly digest email via weekly_monitor()
    """
    logger.info("=== Weekly Auto-Sync Started ===")

    try:
        from app.routers.shopify import _run_sync_pipeline, _create_sync_job
        from app.cron.weekly import weekly_monitor
        from app.services.email import send_churn_alert_email

        supabase = get_supabase_admin()

        # ── Pro users: Auto-sync Shopify ──
        result = supabase.table("shopify_connections").select(
            "shop, access_token, user_id, sync_enabled"
        ).eq("sync_enabled", True).execute()

        stores  = result.data or []
        synced  = 0
        skipped = 0

        logger.info("Found %d Shopify stores to sync", len(stores))

        for store in stores:
            shop         = store.get("shop")
            access_token = store.get("access_token")
            user_id      = store.get("user_id")

            if not shop or not access_token or not user_id:
                skipped += 1
                continue

            # Check plan — only Pro gets auto-sync
            try:
                usage = supabase.table("usage").select(
                    "plan"
                ).eq("user_id", user_id).limit(1).execute()
                plan = (usage.data or [{}])[0].get("plan", "free")
            except Exception:
                plan = "free"

            if plan != "pro":
                logger.info("Skipping sync for %s (plan=%s)", shop, plan)
                skipped += 1
                continue

            try:
                # ── Get previous report's high risk IDs ──
                prev_reports = supabase.table("reports").select(
                    "report_data"
                ).eq("user_id", user_id).eq(
                    "shop", shop
                ).order("created_at", desc=True).limit(2).execute()

                prev_data     = (prev_reports.data or [{}])
                prev_report   = prev_data[1].get("report_data", {}) if len(prev_data) > 1 else {}
                prev_risk_ids = _get_high_risk_ids(prev_report)

                # ── Run sync ──
                job_id = _create_sync_job(
                    shop=shop, user_id=user_id, sync_type="weekly_auto"
                )
                _run_sync_pipeline(job_id, shop, access_token, user_id)
                logger.info("✅ Weekly sync done: %s", shop)
                synced += 1

                # ── Get new report ──
                new_rep = supabase.table("reports").select(
                    "id, report_data"
                ).eq("user_id", user_id).eq(
                    "shop", shop
                ).order("created_at", desc=True).limit(1).execute()

                new_reports = new_rep.data or []
                if not new_reports:
                    continue

                report_id   = new_reports[0]["id"]
                report_data = new_reports[0].get("report_data", {})

                # ── Auto Q&A for Pro ──
                try:
                    qa_pairs = await _generate_auto_qa(report_data)
                    report_data["auto_qa"] = qa_pairs
                    supabase.table("reports").update({
                        "report_data": report_data
                    }).eq("id", report_id).execute()
                    logger.info("✅ Auto Q&A done: %d questions for %s", len(qa_pairs), shop)
                except Exception as exc:
                    logger.error("Auto Q&A failed for %s: %s", shop, exc)

                # ── Smart churn alert — only send if NEW risks ──
                new_risk_ids = _get_high_risk_ids(report_data)
                truly_new    = new_risk_ids - prev_risk_ids

                if truly_new:
                    try:
                        user_resp = supabase.auth.admin.get_user_by_id(user_id)
                        user_obj  = getattr(user_resp, "user", None)
                        if user_obj and user_obj.email:
                            risky = (report_data.get("customer_segments") or {}).get("risky", []) or []
                            new_risky = [
                                c for c in risky
                                if str(c.get("id") or c.get("customer_id", "")) in truly_new
                            ]
                            churn_risk = float(report_data.get("predicted_churn_risk", 0) or 0)

                            send_churn_alert_email(
                                to_email=user_obj.email,
                                shop=shop,
                                high_risk_customers=new_risky,
                                churn_risk=churn_risk,
                            )
                            logger.info(
                                "✅ Smart churn alert sent → %s (%d NEW at-risk)",
                                user_obj.email, len(truly_new)
                            )
                    except Exception as exc:
                        logger.error("Smart churn alert failed for %s: %s", shop, exc)
                else:
                    logger.info(
                        "No new high-risk customers for %s — skipping churn alert", shop
                    )

            except Exception as exc:
                logger.error("❌ Weekly sync failed for %s: %s", shop, exc)
                skipped += 1

        logger.info(
            "=== Weekly Sync Done: %d synced, %d skipped ===", synced, skipped
        )

        # ── Send weekly digest to ALL paid users ──
        # (Starter via CSV report, Pro via latest Shopify report)
        try:
            weekly_monitor()
            logger.info("✅ Weekly digest emails sent to all paid users")
        except Exception as exc:
            logger.error("Weekly digest email failed: %s", exc)

    except Exception as exc:
        logger.exception("Weekly sync job crashed: %s", exc)


def start_scheduler() -> AsyncIOScheduler:
    """Start the APScheduler — weekly only, no daily spam."""
    global _scheduler

    if _scheduler and _scheduler.running:
        logger.info("Scheduler already running")
        return _scheduler

    _scheduler = AsyncIOScheduler(timezone="UTC")

    # Weekly job — every Monday 2am UTC
    # Handles: Pro sync + smart churn alert + weekly email for all paid users
    _scheduler.add_job(
        _run_weekly_sync,
        trigger=CronTrigger(day_of_week="mon", hour=2, minute=0),
        id="weekly_sync",
        name="Weekly Sync + Smart Alerts",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    _scheduler.start()
    logger.info("Scheduler started — Weekly: Mon 2am UTC")
    return _scheduler


def stop_scheduler():
    """Gracefully stop the scheduler."""
    global _scheduler
    if _scheduler and _scheduler.running:
        _scheduler.shutdown(wait=False)
        logger.info("Scheduler stopped")
