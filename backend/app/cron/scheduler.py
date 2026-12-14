"""
backend/app/cron/scheduler.py

Smart email scheduler for DataAgent X.

Schedule:
  Free/Trial → no auto-sync
  Trial Day 5 → "Trial ending in 2 days" email
  Trial Day 7 → Trial expired → downgrade to free
  Starter     → weekly email every Monday
  Pro         → weekly email + smart churn alert + auto-sync + auto Q&A
"""
from __future__ import annotations

import logging
import asyncio
from datetime import datetime, timezone, timedelta

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from app.core.crypto import decrypt_token
from app.core.supabase import get_supabase_admin

logger = logging.getLogger("dataagentx.scheduler")

_scheduler: AsyncIOScheduler | None = None

TRIAL_DAYS = 7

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
    from app.services.agent import chat_with_data_async

    qa_pairs = []
    history  = []

    for question in AUTO_QUESTIONS:
        try:
            answer = await chat_with_data_async(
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
        except Exception as exc:
            logger.error("Auto Q&A failed for '%s': %s", question[:40], exc)

    return qa_pairs


def _get_high_risk_ids(
    report_data: dict,
    tracking_records: list[dict] | None = None,
) -> set:
    # An explicitly supplied list, including an empty one, is authoritative.
    risky = tracking_records
    if risky is None:
        risky = report_data.get("high_risk_customer_tracking")
    if not isinstance(risky, list):
        risky = (report_data.get("customer_segments") or {}).get("risky", []) or []

    return {
        str(c.get("id") or c.get("customer_id", ""))
        for c in risky
        if isinstance(c, dict)
        and str(c.get("id") or c.get("customer_id", "")).strip()
        and (c.get("score", c.get("risk_score", 0)) or 0) > 0.65
    }


def _build_trial_ending_email(days_left: int, dashboard_url: str) -> str:
    """Build trial ending email HTML."""
    urgency_color = "#ef4444" if days_left <= 1 else "#f59e0b"
    urgency_text  = "last day" if days_left <= 1 else f"{days_left} days left"

    return f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#0a0a0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:40px 20px;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">

  <tr><td style="padding-bottom:24px;">
    <p style="margin:0;font-size:11px;font-weight:800;color:#6366f1;text-transform:uppercase;letter-spacing:2px;">DataAgent X</p>
    <h1 style="margin:6px 0 0;font-size:22px;font-weight:800;color:#fff;">
      ⏰ Your free trial ends {'today' if days_left <= 1 else f'in {days_left} days'}
    </h1>
  </td></tr>

  <tr><td style="background:rgba({('239,68,68' if days_left <= 1 else '245,158,11')},0.08);border:1px solid rgba({('239,68,68' if days_left <= 1 else '245,158,11')},0.2);border-radius:14px;padding:20px;margin-bottom:16px;">
    <p style="margin:0;font-size:15px;color:#fff;font-weight:700;">
      You have <span style="color:{urgency_color}">{urgency_text}</span> of full Pro access remaining.
    </p>
    <p style="margin:8px 0 0;font-size:13px;color:#94a3b8;">
      After your trial ends — you'll be moved to the free plan (3 analyses total).
      Upgrade now to keep everything you've built.
    </p>
  </td></tr>
  <tr><td style="height:16px;"></td></tr>

  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:20px;">
    <p style="margin:0 0 14px;font-size:11px;color:#64748b;text-transform:uppercase;font-weight:800;letter-spacing:1px;">
      What you'll lose after trial:
    </p>
    {''.join([
      f'<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;"><span style="color:#ef4444;font-size:14px;">✗</span><span style="font-size:13px;color:#e2e8f0;">{f}</span></div>'
      for f in [
        "Customers about to leave — detected",
        "VIP customer tracking",
        "Money leak detection",
        "AI Business Copilot",
        "Weekly AI email digest",
        "PDF export",
        "Unlimited analyses",
      ]
    ])}
  </td></tr>
  <tr><td style="height:24px;"></td></tr>

  <tr><td>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td width="48%" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:16px;text-align:center;">
        <p style="margin:0;font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;">Starter</p>
        <p style="margin:6px 0 0;font-size:24px;font-weight:800;color:#fff;">$29<span style="font-size:13px;color:#64748b;">/mo</span></p>
        <p style="margin:4px 0 0;font-size:11px;color:#64748b;">10 analyses/month</p>
      </td>
      <td width="4%"></td>
      <td width="48%" style="background:rgba(99,102,241,0.08);border:1px solid rgba(99,102,241,0.2);border-radius:14px;padding:16px;text-align:center;">
        <p style="margin:0;font-size:11px;color:#6366f1;text-transform:uppercase;font-weight:700;">Pro ⭐</p>
        <p style="margin:6px 0 0;font-size:24px;font-weight:800;color:#fff;">$49<span style="font-size:13px;color:#64748b;">/mo</span></p>
        <p style="margin:4px 0 0;font-size:11px;color:#64748b;">Unlimited + Shopify sync</p>
      </td>
    </tr>
    </table>
  </td></tr>
  <tr><td style="height:24px;"></td></tr>

  <tr><td align="center">
    <a href="{dashboard_url}" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;padding:14px 32px;border-radius:10px;font-size:14px;font-weight:700;">
      Upgrade Now — Keep Everything →
    </a>
  </td></tr>
  <tr><td style="height:16px;text-align:center;">
    <p style="margin:8px 0 0;font-size:11px;color:#475569;">
      No pressure — but we'd hate to see you lose your data insights.
    </p>
  </td></tr>
  <tr><td style="height:20px;"></td></tr>

  <tr><td style="text-align:center;border-top:1px solid #1e293b;padding-top:16px;">
    <p style="margin:0;font-size:11px;color:#475569;">DataAgent X · AI Commerce Intelligence · dataagentx.app</p>
  </td></tr>

</table>
</td></tr>
</table>
</body>
</html>"""


def _build_trial_expired_email(dashboard_url: str) -> str:
    """Build trial expired email HTML."""
    return f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#0a0a0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:40px 20px;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">

  <tr><td style="padding-bottom:24px;">
    <p style="margin:0;font-size:11px;font-weight:800;color:#6366f1;text-transform:uppercase;letter-spacing:2px;">DataAgent X</p>
    <h1 style="margin:6px 0 0;font-size:22px;font-weight:800;color:#fff;">
      Your free trial has ended
    </h1>
  </td></tr>

  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:20px;">
    <p style="margin:0;font-size:14px;color:#cbd5e1;line-height:1.6;">
      Your 7-day free trial of DataAgent X Pro has ended.
      You've been moved to the free plan (3 analyses total).
    </p>
    <p style="margin:12px 0 0;font-size:14px;color:#cbd5e1;line-height:1.6;">
      We hope you got to see the value — which customers are about to leave,
      where your revenue is leaking, and your VIP buyers. 
    </p>
    <p style="margin:12px 0 0;font-size:14px;color:#6366f1;font-weight:700;">
      Upgrade to keep these insights coming every week.
    </p>
  </td></tr>
  <tr><td style="height:24px;"></td></tr>

  <tr><td align="center">
    <a href="{dashboard_url}#pricing" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;padding:14px 32px;border-radius:10px;font-size:14px;font-weight:700;">
      See Plans → Start from $29/mo
    </a>
  </td></tr>
  <tr><td style="height:8px;text-align:center;">
    <p style="margin:8px 0 0;font-size:11px;color:#475569;">
      Less than the cost of one lost customer. Cancel anytime.
    </p>
  </td></tr>
  <tr><td style="height:20px;"></td></tr>

  <tr><td style="text-align:center;border-top:1px solid #1e293b;padding-top:16px;">
    <p style="margin:0;font-size:11px;color:#475569;">DataAgent X · dataagentx.app</p>
  </td></tr>

</table>
</td></tr>
</table>
</body>
</html>"""


# ─────────────────────────────────────────────
# TRIAL MONITOR (runs daily)
# ─────────────────────────────────────────────

async def _run_trial_monitor():
    """
    Runs every day at 9am UTC.

    Checks all users:
    - Day 5 of trial → send "2 days left" warning email
    - Day 7 of trial → send "trial expired" email + downgrade to free
    """
    logger.info("=== Trial Monitor Started ===")

    try:
        from app.services.email import send_email

        supabase     = get_supabase_admin()
        dashboard_url = "https://www.dataagentx.app/dashboard"
        now          = datetime.now(timezone.utc)

        # Trial accounts are stored as plan="trial" until they expire.
        # Legacy/free rows are included so an active trial that was created
        # through an older path is still monitored, but an already-downgraded
        # free row will never receive the expiry email repeatedly.
        result = (
            supabase.table("usage")
            .select("user_id, plan, trial_start, created_at")
            .in_("plan", ["trial", "free"])
            .execute()
        )

        users = result.data or []
        logger.info(
            "Checking %d trial/free users for trial status",
            len(users),
        )

        warned   = 0
        expired  = 0
        skipped  = 0

        for user in users:
            user_id = user.get("user_id")
            plan = str(user.get("plan") or "free").lower()
            trial_start = user.get("trial_start") or user.get("created_at")

            if not user_id or not trial_start:
                skipped += 1
                continue

            try:
                # Parse trial start date
                if isinstance(trial_start, str):
                    trial_start_dt = datetime.fromisoformat(
                        trial_start.replace("Z", "+00:00")
                    )
                else:
                    trial_start_dt = trial_start

                if trial_start_dt.tzinfo is None:
                    trial_start_dt = trial_start_dt.replace(tzinfo=timezone.utc)

                days_since_signup = (now - trial_start_dt).days
                trial_end = trial_start_dt + timedelta(days=TRIAL_DAYS)
                days_left = max(0, (trial_end - now).days)

                # A row already downgraded to free has no pending expiry
                # action. The API enforces expiry from time, so the scheduler
                # is only responsible for notification/maintenance.
                if plan == "free" and days_since_signup >= TRIAL_DAYS:
                    skipped += 1
                    continue

                # Get user email
                user_resp = supabase.auth.admin.get_user_by_id(user_id)
                user_obj  = getattr(user_resp, "user", None)
                if not user_obj or not user_obj.email:
                    skipped += 1
                    continue

                email = user_obj.email

                # Day 5 → send warning (2 days left)
                if days_since_signup == 5:
                    html = _build_trial_ending_email(2, dashboard_url)
                    send_email(
                        to_email=email,
                        subject="⏰ Your DataAgent X trial ends in 2 days",
                        html_content=html,
                    )
                    logger.info("✅ Trial warning sent (2 days) → %s", email)
                    warned += 1

                # Day 6 → send final warning (1 day left)
                elif days_since_signup == 6:
                    html = _build_trial_ending_email(1, dashboard_url)
                    send_email(
                        to_email=email,
                        subject="🚨 Last day of your DataAgent X free trial!",
                        html_content=html,
                    )
                    logger.info("✅ Trial warning sent (1 day) → %s", email)
                    warned += 1

                # Day 7+ → trial expired → downgrade trial row to free.
                # Access is enforced immediately by check_usage_limit(); the
                # scheduler must NOT be required for security and must NOT
                # wipe analyses_used history.
                elif days_since_signup >= TRIAL_DAYS:
                    if plan == "trial":
                        supabase.table("usage").update({
                            "plan": "free",
                            "analyses_limit": 3,
                        }).eq("user_id", user_id).execute()

                        # Send expired email once when the row transitions
                        # from trial -> free. Since subsequent runs see
                        # plan="free" and skip above, this does not repeat.
                        html = _build_trial_expired_email(dashboard_url)
                        send_email(
                            to_email=email,
                            subject=(
                                "Your DataAgent X free trial has ended — see plans"
                            ),
                            html_content=html,
                        )

                        logger.info(
                            "✅ Trial expired + email sent → %s",
                            email,
                        )
                        expired += 1
                    else:
                        skipped += 1
                    html = _build_trial_expired_email(dashboard_url)
                    send_email(
                        to_email=email,
                        subject="Your DataAgent X free trial has ended — see plans",
                        html_content=html,
                    )
                    logger.info("✅ Trial expired + email sent → %s", email)
                    expired += 1

                else:
                    skipped += 1

            except Exception as exc:
                logger.error("Trial check failed for %s: %s", user_id, exc)
                skipped += 1

        logger.info(
            "=== Trial Monitor Done: %d warned, %d expired, %d skipped ===",
            warned, expired, skipped
        )

    except Exception as exc:
        logger.exception("Trial monitor crashed: %s", exc)


# ─────────────────────────────────────────────
# WEEKLY SYNC
# ─────────────────────────────────────────────

async def _run_weekly_sync():
    """
    Runs every Monday 2am UTC.
    Pro → auto-sync + smart churn alert + auto Q&A
    All paid → weekly digest email
    """
    logger.info("=== Weekly Auto-Sync Started ===")

    try:
        from app.routers.shopify import _run_sync_pipeline, _create_sync_job
        from app.cron.weekly import weekly_monitor
        from app.services.email import send_churn_alert_email

        supabase = get_supabase_admin()

        result  = supabase.table("shopify_connections").select(
            "shop, access_token, user_id, sync_enabled"
        ).eq("sync_enabled", True).execute()

        stores  = result.data or []
        synced  = 0
        skipped = 0

        for store in stores:
            shop         = store.get("shop")
            raw_token = store.get("access_token")
            access_token = decrypt_token(raw_token) if raw_token else None
            user_id      = store.get("user_id")

            if not shop or not access_token or not user_id:
                skipped += 1
                continue

            try:
                usage = (
                    supabase.table("usage")
                    .select("plan")
                    .eq("user_id", user_id)
                    .limit(1)
                    .execute()
                )
                plan = str(
                    (usage.data or [{}])[0].get("plan") or "free"
                ).lower()
            except Exception:
                # Fail closed for automated sync.
                plan = "unknown"

            if plan != "pro":
                skipped += 1
                continue

            try:
                prev_reports = supabase.table("reports").select(
                    "id, report_data"
                ).eq("user_id", user_id).eq(
                    "shop", shop
                ).order("created_at", desc=True).limit(2).execute()

                prev_data = prev_reports.data or []
                prev_report = (
                    prev_data[1].get("report_data", {}) or {}
                    if len(prev_data) > 1 else {}
                )
                prev_report_id = (
                    prev_data[1].get("id") if len(prev_data) > 1 else None
                )

                # A marker distinguishes a valid empty snapshot from legacy data.
                previous_meta = prev_report.get("_meta") or {}
                previous_uses_private_tracking = (
                    previous_meta.get("risk_tracking_schema") == 1
                )
                prev_tracking_records = None
                if prev_report_id:
                    try:
                        from app.services.risk_tracking import load_risk_tracking
                        prev_tracking_records = load_risk_tracking(
                            supabase, str(prev_report_id), user_id
                        )
                    except Exception as tracking_exc:
                        if previous_uses_private_tracking:
                            raise RuntimeError(
                                "Could not load previous private risk snapshot"
                            ) from tracking_exc
                        logger.warning(
                            "Could not load legacy tracking for %s: %s",
                            shop,
                            tracking_exc,
                        )

                # Let the helper fall back only for legacy reports.
                if (
                    not previous_uses_private_tracking
                    and not prev_tracking_records
                ):
                    prev_tracking_records = None

                prev_risk_ids = _get_high_risk_ids(
                    prev_report, prev_tracking_records
                )

                job_id = _create_sync_job(shop=shop, user_id=user_id, sync_type="weekly_auto")
                sync_succeeded = _run_sync_pipeline(
                    job_id, shop, access_token, user_id
                )
                if not sync_succeeded:
                    skipped += 1
                    continue

                logger.info("✅ Weekly sync done: %s", shop)
                synced += 1

                new_rep = supabase.table("reports").select(
                    "id, report_data"
                ).eq("user_id", user_id).eq(
                    "shop", shop
                ).order("created_at", desc=True).limit(1).execute()

                new_reports = new_rep.data or []
                if not new_reports:
                    continue

                report_id   = new_reports[0]["id"]
                report_data = new_reports[0].get("report_data", {}) or {}

                # This report should have its full tracking snapshot in private storage.
                from app.services.risk_tracking import load_risk_tracking
                new_tracking_records = load_risk_tracking(
                    supabase, str(report_id), user_id
                )

                # Auto Q&A
                try:
                    qa_pairs = await _generate_auto_qa(report_data)
                    report_data["auto_qa"] = qa_pairs
                    supabase.table("reports").update({
                        "report_data": report_data
                    }).eq("id", report_id).execute()
                except Exception as exc:
                    logger.error("Auto Q&A failed for %s: %s", shop, exc)

                # Smart churn alert — only NEW risks
                new_risk_ids = _get_high_risk_ids(
                    report_data, new_tracking_records
                )
                truly_new = new_risk_ids - prev_risk_ids

                if truly_new:
                    try:
                        user_resp = supabase.auth.admin.get_user_by_id(user_id)
                        user_obj  = getattr(user_resp, "user", None)
                        if user_obj and user_obj.email:
                            new_risky = [
                                c for c in new_tracking_records
                                if isinstance(c, dict)
                                and str(
                                    c.get("id") or c.get("customer_id", "")
                                ) in truly_new
                            ]
                            send_churn_alert_email(
                                to_email=user_obj.email,
                                shop=shop,
                                high_risk_customers=new_risky,
                                churn_risk=float(report_data.get("predicted_churn_risk", 0) or 0),
                                total_high_risk_count=len(new_risky),
                            )
                    except Exception as exc:
                        logger.error("Smart churn alert failed for %s: %s", shop, exc)

            except Exception as exc:
                logger.error("❌ Weekly sync failed for %s: %s", shop, exc)
                skipped += 1

        logger.info("=== Weekly Sync Done: %d synced, %d skipped ===", synced, skipped)

        # Weekly digest to all paid users
        try:
            weekly_monitor()
        except Exception as exc:
            logger.error("Weekly digest failed: %s", exc)

    except Exception as exc:
        logger.exception("Weekly sync crashed: %s", exc)


# ─────────────────────────────────────────────
# SCHEDULER SETUP
# ─────────────────────────────────────────────

def start_scheduler() -> AsyncIOScheduler:
    global _scheduler

    if _scheduler and _scheduler.running:
        return _scheduler

    _scheduler = AsyncIOScheduler(timezone="UTC")

    # Weekly sync — Monday 2am UTC
    _scheduler.add_job(
        _run_weekly_sync,
        trigger=CronTrigger(day_of_week="mon", hour=2, minute=0),
        id="weekly_sync",
        name="Weekly Sync + Smart Alerts",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # Trial monitor — every day 9am UTC
    _scheduler.add_job(
        _run_trial_monitor,
        trigger=CronTrigger(hour=9, minute=0),
        id="trial_monitor",
        name="Trial Monitor + Expiry",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    _scheduler.start()
    logger.info(
        "Scheduler started — Weekly: Mon 2am UTC | Trial monitor: daily 9am UTC"
    )
    return _scheduler


def stop_scheduler():
    global _scheduler
    if _scheduler and _scheduler.running:
        _scheduler.shutdown(wait=False)
        logger.info("Scheduler stopped")
