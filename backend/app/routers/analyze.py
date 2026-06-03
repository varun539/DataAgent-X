"""
app/routers/analyze.py
Thin HTTP wrapper around app.services.analyzer

Added:
- Instant churn alert after CSV upload for Starter + Pro users
- Only fires if high risk customers detected
- Smart — doesn't spam if no risk found
"""

from __future__ import annotations

import io
import logging

import pandas as pd
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile

from app.core.supabase import get_supabase_admin
from app.services.analyzer import analyze_dataframe
from app.routers.billing import check_usage_limit, increment_usage

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
router  = APIRouter()
logger  = logging.getLogger("dataagentx.analyze")

MAX_FILE_SIZE = 25 * 1024 * 1024
MIN_ROWS      = 30

PLAN_FEATURES = {
    "free": {
        "ai_copilot":    False,
        "vip_customers": False,
        "money_leaks":   False,
        "pdf_export":    False,
        "shopify_sync":  False,
    },
    "starter": {
        "ai_copilot":    True,
        "vip_customers": True,
        "money_leaks":   True,
        "pdf_export":    True,
        "shopify_sync":  False,
    },
    "pro": {
        "ai_copilot":    True,
        "vip_customers": True,
        "money_leaks":   True,
        "pdf_export":    True,
        "shopify_sync":  True,
    },
}


def _get_plan_features(plan: str) -> dict:
    return PLAN_FEATURES.get(plan, PLAN_FEATURES["free"])


def _apply_plan_gates(result: dict, plan: str) -> dict:
    """Strip or gate features from result based on plan."""
    features = _get_plan_features(plan)

    result["plan"]          = plan
    result["plan_features"] = features

    if not features["vip_customers"]:
        if "customer_segments" in result:
            result["customer_segments"]["loyal"] = []
        result["vip_customers_locked"] = True

    if not features["money_leaks"]:
        result["money_leaks"]        = []
        result["money_leaks_locked"] = True

    if not features["ai_copilot"]:
        result["ai_copilot_locked"] = True

    if not features["pdf_export"]:
        result["pdf_locked"] = True

    if not features["shopify_sync"]:
        result["shopify_sync_locked"] = True

    return result


async def _send_instant_churn_alert(
    user_id: str,
    result: dict,
    plan: str,
) -> None:
    """
    Send instant churn alert after CSV upload.
    Only for Starter + Pro users.
    Only if high risk customers detected.
    """
    if plan not in ("starter", "pro"):
        return

    try:
        from app.services.email import send_churn_alert_email

        supabase = get_supabase_admin()

        # Get user email
        user_resp = supabase.auth.admin.get_user_by_id(user_id)
        user_obj  = getattr(user_resp, "user", None)
        if not user_obj or not user_obj.email:
            return

        email = user_obj.email

        # Extract high risk customers
        risky      = (result.get("customer_segments") or {}).get("risky", []) or []
        high_risk  = [c for c in risky if (c.get("score") or 0) > 0.65]
        churn_risk = float(result.get("predicted_churn_risk", 0) or 0)

        if not high_risk:
            logger.info("No high risk customers in upload — skipping alert")
            return

        # Send alert
        send_churn_alert_email(
            to_email=email,
            shop="Your Store (CSV Upload)",
            high_risk_customers=high_risk,
            churn_risk=churn_risk,
        )

        logger.info(
            "✅ Instant churn alert sent → %s (%d at-risk, plan=%s)",
            email, len(high_risk), plan
        )

    except Exception as exc:
        logger.warning("Instant churn alert failed for %s: %s", user_id, exc)


# ─────────────────────────────────────────────
# ANALYZE CSV
# ─────────────────────────────────────────────

@limiter.limit("10/minute")
@router.post("/")
async def analyze_csv(
    request: Request,
    file: UploadFile = File(...),
    mode: str = Form("revenue"),
    user_id: str = Form("anonymous"),
):
    # ── File validation ──────────────────────
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files allowed")

    content = await file.read()

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"File too large (max {MAX_FILE_SIZE // (1024 * 1024)} MB)",
        )

    # ── Read CSV ─────────────────────────────
    try:
        df_raw = pd.read_csv(io.BytesIO(content))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid CSV format")

    if len(df_raw) < MIN_ROWS:
        raise HTTPException(
            status_code=400,
            detail=f"Need ≥{MIN_ROWS} rows, got {len(df_raw)}",
        )

    # ── Usage gate ───────────────────────────
    plan = "free"
    if user_id != "anonymous":
        usage = check_usage_limit(user_id)
        plan  = usage.get("plan", "free")

        if not usage["allowed"]:
            raise HTTPException(
                status_code=403,
                detail={
                    "error":   "limit_reached",
                    "plan":    plan,
                    "used":    usage["used"],
                    "limit":   usage["limit"],
                    "message": (
                        f"You've used {usage['used']}/{usage['limit']} analyses. "
                        "Upgrade to continue."
                    ),
                },
            )

    # ── Run analysis ─────────────────────────
    try:
        result = await analyze_dataframe(
            df_raw=df_raw,
            mode=mode,
            filename=file.filename,
            metadata={"user_id": user_id},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("Analysis failed")
        raise HTTPException(status_code=500, detail=f"Analysis failed: {exc}")

    # ── Increment usage ──────────────────────
    if user_id != "anonymous":
        increment_usage(user_id)

    # ── Apply plan feature gates ─────────────
    result = _apply_plan_gates(result, plan)

    # ── Save report ──────────────────────────
    try:
        supabase = get_supabase_admin()
        supabase.table("reports").insert({
            "id":          result.get("session_id"),
            "shop":        "upload",
            "user_id":     user_id,
            "report_type": "csv_upload",
            "report_data": result,
            "created_at":  (result.get("_meta", {}) or {}).get("created_at"),
        }).execute()
    except Exception as exc:
        logger.warning(f"Supabase save failed: {exc}")

    # ── Instant churn alert for paid users ───
    # Fire and forget — don't block the response
    if user_id != "anonymous" and plan in ("starter", "pro"):
        try:
            import asyncio
            asyncio.create_task(
                _send_instant_churn_alert(user_id, result, plan)
            )
        except Exception as exc:
            logger.warning("Could not schedule churn alert: %s", exc)

    return result


# ─────────────────────────────────────────────
# REPORT HISTORY
# ─────────────────────────────────────────────

@router.get("/reports")
async def list_reports(user_id: str, limit: int = 20):
    try:
        supabase = get_supabase_admin()
        resp = (
            supabase.table("reports")
            .select("id, shop, report_type, created_at, report_data")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )

        reports = []
        for row in (resp.data or []):
            data      = row.get("report_data", {}) or {}
            retention = data.get("retention_metrics", {}) or {}
            overview  = data.get("overview", {}) or {}
            kpis      = overview.get("kpis", {}) or {}

            reports.append({
                "id":                  row.get("id"),
                "shop":                row.get("shop"),
                "report_type":         row.get("report_type"),
                "created_at":          row.get("created_at"),
                "forecast":            data.get("monthly_revenue_forecast", 0),
                "health_score":        retention.get("customer_health_score", 0),
                "repeat_rate":         retention.get("repeat_customer_rate", 0),
                "high_risk_customers": retention.get("high_risk_customers", 0),
                "top_driver":          kpis.get("top_driver"),
                "forecast_confidence": kpis.get("forecast_confidence"),
                "ai_summary":          data.get("ai_summary", ""),
                "has_alerts":          len(data.get("alerts", [])) > 0,
                "money_leaks_count":   len(data.get("money_leaks", [])),
                "plan":                data.get("plan", "free"),
            })

        return {"success": True, "reports": reports}

    except Exception as exc:
        logger.exception("Failed to fetch reports")
        raise HTTPException(
            status_code=500, detail=f"Failed to fetch reports: {exc}"
        )


# ─────────────────────────────────────────────
# SINGLE REPORT
# ─────────────────────────────────────────────

@router.get("/report/{report_id}")
async def get_report(report_id: str):
    try:
        supabase = get_supabase_admin()
        resp = (
            supabase.table("reports")
            .select("*")
            .eq("id", report_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        if not rows:
            raise HTTPException(status_code=404, detail="Report not found")
        return rows[0]["report_data"]
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Failed to fetch report")
        raise HTTPException(
            status_code=500, detail=f"Failed to fetch report: {exc}"
        )


# ─────────────────────────────────────────────
# USAGE / PLAN
# ─────────────────────────────────────────────

@router.get("/usage/{user_id}")
async def get_usage(user_id: str):
    try:
        supabase = get_supabase_admin()
        resp = (
            supabase.table("usage")
            .select("*")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        if not rows:
            return {
                "user_id":        user_id,
                "plan":           "free",
                "analyses_used":  0,
                "analyses_limit": 3,
                "plan_features":  _get_plan_features("free"),
            }
        row  = rows[0]
        plan = row.get("plan", "free")
        return {
            "user_id":        user_id,
            "plan":           plan,
            "analyses_used":  row.get("analyses_used", 0),
            "analyses_limit": row.get("analyses_limit", 3),
            "plan_features":  _get_plan_features(plan),
        }
    except Exception as exc:
        logger.warning(f"Usage fetch failed: {exc}")
        return {
            "user_id":        user_id,
            "plan":           "free",
            "analyses_used":  0,
            "analyses_limit": 3,
            "plan_features":  _get_plan_features("free"),
        }
