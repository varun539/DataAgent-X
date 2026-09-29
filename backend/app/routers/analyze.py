"""
app/routers/analyze.py
Thin HTTP wrapper around app.services.analyzer

Features:
- CSV upload + ML analysis
- Plan feature gating
PLAN_FEATURES- Usage limits
- Instant churn alert after upload
- Report comparison (Won Back / Still At Risk / Newly Flagged)
- Identifier type detection (id / email / name)
"""

from __future__ import annotations

import io
import logging

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile

from app.core.supabase import get_supabase_admin
from app.core.auth import get_current_user_id
from app.services.analyzer import analyze_dataframe
from app.routers.billing import (check_usage_limit, increment_usage, release_analysis_slot)

from app.core.rate_limit import limiter

router  = APIRouter()
logger  = logging.getLogger("dataagentx.analyze")

MAX_FILE_SIZE = 25 * 1024 * 1024  # 25MB
MIN_ROWS      = 30
PLAN_FEATURES = {
    "free": {
        "ai_copilot":    False,
        "vip_customers": False,
        "money_leaks":   False,
        "pdf_export":    False,
        "shopify_sync":  False,
    },
    "trial": {
        "ai_copilot":    True,
        "vip_customers": True,
        "money_leaks":   True,
        "pdf_export":    True,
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
# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────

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


def _detect_identifier_type(df: pd.DataFrame) -> tuple[str, str]:
    """
    Detect what customer identifier is available in the CSV.
    Returns (identifier_type, identifier_quality)
    """
    cols = [c.lower() for c in df.columns]

    if "customer_id" in cols or "customer id" in cols:
        return "id", "excellent"
    elif "email" in cols or "customer_email" in cols or "billing_email" in cols or "buyer_email" in cols:
        return "email", "good"
    elif "name" in cols or "customer_name" in cols or "customer name" in cols:
        return "name", "warning"
    else:
        return "unknown", "warning"


def _get_customer_identifier(customer: dict) -> str:
    """
    Get best unique identifier for a customer.
    Priority: id → customer_id → email → name
    """
    return (
        str(customer.get("id") or "").strip()
        or str(customer.get("customer_id") or "").strip()
        or str(customer.get("email") or "").strip()
        or str(customer.get("customer_email") or "").strip()
        or str(customer.get("name") or "").strip()
        or "unknown"
    ).lower()


def _require_report_access(user_id: str) -> dict:
    """
    Authoritative server-side access gate for existing reports.

    Report viewing is independent of the paid plan's analysis quota:
    Starter/Pro users can still view their historical reports even when
    their analysis limit has been reached.

    Expired unpaid users are fully locked out. Billing verification
    failures also fail closed.
    """
    access = check_usage_limit(user_id)

    product_locked = (
        access.get("trial_expired") is True
        or access.get("product_locked") is True
        or access.get("plan") == "unknown"
    )

    if product_locked:
        trial_expired = bool(
            access.get("trial_expired") or access.get("product_locked")
        )

        raise HTTPException(
            status_code=403,
            detail={
                "error": "trial_expired" if trial_expired else "access_unavailable",
                "message": (
                    "Your free trial has ended. "
                    "Choose a paid plan to view reports."
                    if trial_expired
                    else "Unable to verify account access. Please try again."
                ),
            },
        )

    return access


# ─────────────────────────────────────────────
# REPORT COMPARISON
# ─────────────────────────────────────────────

async def _compare_with_previous(
    user_id: str,
    new_result: dict,
    supabase,
) -> dict:
    """
    Compare new report with previous to track customer changes.

    Tags customers as:
    - "new"           → newly flagged this week
    - "still_at_risk" → was risky before, still risky
    - "won_back"      → was risky before, bought again ✅
    """
    try:
        # Get last 2 reports for this user
        prev = supabase.table("reports").select(
            "report_data"
        ).eq("user_id", user_id).order(
            "created_at", desc=True
        ).limit(2).execute()

        rows = prev.data or []

        # No previous report → mark all customers as new
        if len(rows) < 2:
            risky = (new_result.get("customer_segments") or {}).get("risky", [])
            for c in risky:
                c["status"] = "new"
            new_result["newly_at_risk"]      = risky
            new_result["still_at_risk"]      = []
            new_result["won_back_customers"] = []
            return new_result

        prev_data = rows[1].get("report_data", {}) or {}

        # Get previous at-risk customers
        prev_risky_full = (
            prev_data.get("customer_segments") or {}
        ).get("risky", []) or []

        # Build previous risk ID set
        prev_risky_ids = {
            _get_customer_identifier(c)
            for c in prev_risky_full
            if _get_customer_identifier(c) != "unknown"
        }

        # Get new at-risk customers
        new_risky = (
            new_result.get("customer_segments") or {}
        ).get("risky", []) or []

        # Build new risk ID set
        new_risky_ids = {
            _get_customer_identifier(c)
            for c in new_risky
            if _get_customer_identifier(c) != "unknown"
        }

        # Tag each new at-risk customer
        for c in new_risky:
            cid = _get_customer_identifier(c)
            if cid in prev_risky_ids:
                c["status"] = "still_at_risk"
            else:
                c["status"] = "new"

        # Find won-back customers
        # Were at-risk before but NOT in new risky list = they bought again!
        won_back = [
            {**c, "status": "won_back"}
            for c in prev_risky_full
            if _get_customer_identifier(c) not in new_risky_ids
            and _get_customer_identifier(c) != "unknown"
        ]

        # Add all to result
        new_result["won_back_customers"] = won_back
        new_result["newly_at_risk"] = [
            c for c in new_risky if c.get("status") == "new"
        ]
        new_result["still_at_risk"] = [
            c for c in new_risky if c.get("status") == "still_at_risk"
        ]

        logger.info(
            "Report comparison: %d new risk, %d still risk, %d won back",
            len(new_result["newly_at_risk"]),
            len(new_result["still_at_risk"]),
            len(won_back),
        )

        return new_result

    except Exception as exc:
        logger.warning("Compare with previous failed: %s", exc)
        return new_result


# ─────────────────────────────────────────────
# INSTANT CHURN ALERT
# ─────────────────────────────────────────────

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
    if plan not in ("trial","starter", "pro"):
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
        risky     = (result.get("customer_segments") or {}).get("risky", []) or []
        high_risk = [c for c in risky if (c.get("score") or 0) > 0.65]
        churn_risk = float(result.get("predicted_churn_risk", 0) or 0)

        if not high_risk:
            logger.info("No high risk customers in upload — skipping alert")
            return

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
    current_user_id: str = Depends(get_current_user_id),
):
    # Trust only the authenticated Supabase identity.
    # A client-supplied user_id must never control account access.
    user_id = current_user_id

    # Server-side access gate: expired trials are hard-locked here,
    # before any analysis work, so frontend restrictions cannot be bypassed.
    usage = check_usage_limit(user_id)
    plan = usage.get("plan", "free")

    if not usage.get("allowed", False):
        raise HTTPException(
            status_code=403,
            detail={
                "error": (
                    "trial_expired"
                    if usage.get("trial_expired")
                    else "limit_reached"
                ),
                "plan": plan,
                "used": usage.get("used", 0),
                "limit": usage.get("limit", 0),
                "trial_expired": bool(usage.get("trial_expired", False)),
                "message": usage.get(
                    "message",
                    "Your account cannot run analysis. Please choose a paid plan to continue.",
                ),
            },
        )
    # ── File type validation ─────────────────
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are allowed")

    # ── File size validation ─────────────────
    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"File too large. Maximum size is {MAX_FILE_SIZE // (1024 * 1024)}MB",
        )

    # ── Read CSV ─────────────────────────────
    try:
        df_raw = pd.read_csv(io.BytesIO(content))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid CSV format. Please check your file.")

    # ── Minimum rows check ───────────────────
    if len(df_raw) < MIN_ROWS:
        raise HTTPException(
            status_code=400,
            detail=f"Not enough data. Need at least {MIN_ROWS} orders, got {len(df_raw)}. Export more order history from your store.",
        )

    # ── Detect identifier type ───────────────
    identifier_type, identifier_quality = _detect_identifier_type(df_raw)
    logger.info("Identifier detected: type=%s quality=%s", identifier_type, identifier_quality)

    # ── Reserve analysis quota before expensive ML work ─────────
    analysis_limit = int(
        usage.get("limit") or 0
    )

    if not increment_usage(
        user_id,
        analysis_limit,
    ):
        raise HTTPException(
            status_code=403,
            detail={
                "error": "limit_reached",
                "plan": plan,
                "used": usage.get("used", 0),
                "limit": analysis_limit,
                "message": (
                    "Your analysis limit has been reached. "
                    "Choose a paid plan to continue."
                ),
            },
        )

    # ── Run ML analysis ──────────────────────
    try:
        result = await analyze_dataframe(
            df_raw=df_raw,
            mode=mode,
            filename=file.filename,
            metadata={"user_id": user_id},
        )
    except ValueError as exc:
        if not release_analysis_slot(user_id):
            logger.error(
                "Failed to release reserved analysis slot "
                "after validation failure: user=%s",
                user_id,
            )
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        if not release_analysis_slot(user_id):
            logger.error(
                "Failed to release reserved analysis slot "
                "after analysis failure: user=%s",
                user_id,
            )
        logger.exception("Analysis failed")
        raise HTTPException(
            status_code=500,
            detail=f"Analysis failed: {exc}",
        )

    # ── Add identifier info to result ────────
    result["identifier_type"]    = identifier_type
    result["identifier_quality"] = identifier_quality
    result["total_rows"]         = len(df_raw)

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
        logger.warning("Supabase save failed: %s", exc)

    # ── Compare with previous report ─────────
    # Tags customers: won_back / still_at_risk / newly_at_risk
    if plan in ("trial", "starter", "pro"):
        try:
            supabase = get_supabase_admin()
            result = await _compare_with_previous(user_id, result, supabase)
        except Exception as exc:
            logger.warning("Report comparison failed: %s", exc)

    # ── Instant churn alert ──────────────────
    # Fire and forget — doesn't block response
    if plan in ("trial", "starter", "pro"):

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
async def list_reports(
    limit: int = 20,
    current_user_id: str = Depends(get_current_user_id),
):
    if limit < 1 or limit > 50:
        raise HTTPException(
            status_code=400,
            detail="Limit must be between 1 and 50.",
        )

    # Server-side report access gate.
    # This is independent of the frontend state, so an expired user
    # cannot retrieve report history even by calling the API directly.
    _require_report_access(current_user_id)

    try:
        supabase = get_supabase_admin()
        resp = (
            supabase.table("reports")
            .select("id, shop, report_type, created_at, report_data")
            .eq("user_id", current_user_id)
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
                "currency": (data.get("revenue", {}) or {}).get("currency", "$"),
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
async def get_report(
    report_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    # Server-side report access gate.
    # This runs before the database lookup, preventing direct report-ID
    # access for expired free-trial users.
    _require_report_access(current_user_id)

    try:
        supabase = get_supabase_admin()
        resp = (
            supabase.table("reports")
            .select("*")
            .eq("id", report_id)
            .eq("user_id", current_user_id)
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

# ─────────────────────────────────────────────
# USAGE / PLAN
# ─────────────────────────────────────────────

# ─────────────────────────────────────────────
# USAGE / PLAN
# ─────────────────────────────────────────────

@router.get("/usage/{user_id}")
async def get_usage(
    user_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    """
    Return authoritative usage/access state for the authenticated user.

    The billing router is the single source of truth for:
    - trial expiry
    - product lock
    - analysis quota

    The caller may only inspect their own usage.
    """
    if user_id != current_user_id:
        raise HTTPException(status_code=403, detail="Access denied")

    try:
        access = check_usage_limit(user_id)

        plan = access.get("plan", "free")
        trial = bool(access.get("trial", False))
        trial_expired = bool(access.get("trial_expired", False))
        product_locked = bool(
            access.get("product_locked", False)
            or trial_expired
            or plan == "unknown"
        )

        analyses_used = access.get("used", 0)
        analyses_limit = access.get("limit", 3)

        # For an active trial, expose the trial feature set.
        # For expired/paid users, preserve the actual effective plan
        # returned by the authoritative billing check.
        effective_plan = "trial" if trial else plan

        return {
            "user_id": user_id,
            "plan": effective_plan,
            "analyses_used": analyses_used,
            "analyses_limit": analyses_limit,
            "plan_features": _get_plan_features(effective_plan),
            "trial": trial,
            "trial_days_left": access.get("trial_days_left", 0),
            # IMPORTANT: these two server-authoritative timestamps are
            # required by the dashboard's live trial countdown.
            "trial_ends_at": access.get("trial_ends_at"),
            "server_now": access.get("server_now"),
            "trial_expired": trial_expired,
            "product_locked": product_locked,
            # IMPORTANT:
            # can_analyze is quota capability only.
            # It must never be used as the global product lock.
            "can_analyze": bool(access.get("allowed", False)),
            "message": access.get("message"),
        }

    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Usage fetch failed: %s", exc)
        raise HTTPException(
            status_code=500,
            detail="Unable to verify account access",
        )
