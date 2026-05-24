"""
app/routers/analyze.py
Thin HTTP wrapper around app.services.analyzer
Handles:
- CSV upload analysis
- Report persistence
- Report history
- Single report fetch
"""

from __future__ import annotations

import io
import logging

import pandas as pd
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile


from app.core.supabase import get_supabase_admin
from app.services.analyzer import analyze_dataframe


from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(
    key_func=get_remote_address
)

router = APIRouter()

logger = logging.getLogger("dataagentx.analyze")

MAX_FILE_SIZE = 25 * 1024 * 1024
MIN_ROWS = 30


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
    """
    Upload CSV → analyze → save report
    """

    # ─────────────────────────
    # FILE VALIDATION
    # ─────────────────────────
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=400,
            detail="Only CSV files allowed",
        )

    content = await file.read()

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"File too large (max {MAX_FILE_SIZE // (1024 * 1024)} MB)",
        )

    # ─────────────────────────
    # READ CSV
    # ─────────────────────────
    try:
        df_raw = pd.read_csv(io.BytesIO(content))
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Invalid CSV format",
        )

    if len(df_raw) < MIN_ROWS:
        raise HTTPException(
            status_code=400,
            detail=f"Need ≥{MIN_ROWS} rows, got {len(df_raw)}",
        )

    # ─────────────────────────
    # RUN ANALYSIS
    # ─────────────────────────
    try:
        result = await analyze_dataframe(
            df_raw=df_raw,
            mode=mode,
            filename=file.filename,
            metadata={
                "user_id": user_id,
            },
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        )

    except Exception as exc:

        logger.exception(
            "Analysis failed"
        )

        raise HTTPException(
            status_code=500,
            detail=f"Analysis failed: {exc}",
        )

    # ─────────────────────────
    # SAVE REPORT
    # ─────────────────────────
    try:

        supabase = get_supabase_admin()

        supabase.table("reports").insert({

            "id": result.get("session_id"),

            "shop": "upload",

            "user_id": user_id,

            "report_type": "csv_upload",

            "report_data": result,

            "created_at": (
                result.get("_meta", {})
                .get("created_at")
            ),

        }).execute()

    except Exception as exc:

        logger.warning(
            f"Supabase save failed: {exc}"
        )

        # Don't fail request if DB save fails

    return result


# ─────────────────────────────────────────────
# REPORT HISTORY
# ─────────────────────────────────────────────
@router.get("/reports")
async def list_reports(
    user_id: str,
    limit: int = 20
):
    """
    Intelligent report history
    for dashboard sidebar + comparisons
    """

    try:

        supabase = get_supabase_admin()

        resp = (
            supabase
            .table("reports")
            .select(
                """
                id,
                shop,
                report_type,
                created_at,
                report_data
                """
            )
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )

        reports = []

        for row in (resp.data or []):

            data = (
                row.get("report_data", {})
                or {}
            )

            retention = (
                data.get("retention_metrics", {})
                or {}
            )

            overview = (
                data.get("overview", {})
                or {}
            )

            kpis = (
                overview.get("kpis", {})
                or {}
            )

            reports.append({

                "id": row.get("id"),

                "shop": row.get("shop"),

                "report_type": row.get("report_type"),

                "created_at": row.get("created_at"),

                # ─────────────────────
                # KPI PREVIEWS
                # ─────────────────────
                "forecast": data.get(
                    "monthly_revenue_forecast",
                    0
                ),

                "health_score": retention.get(
                    "customer_health_score",
                    0
                ),

                "repeat_rate": retention.get(
                    "repeat_customer_rate",
                    0
                ),

                "high_risk_customers": retention.get(
                    "high_risk_customers",
                    0
                ),

                # ─────────────────────
                # AI CONTEXT
                # ─────────────────────
                "top_driver": kpis.get(
                    "top_driver"
                ),

                "forecast_confidence": kpis.get(
                    "forecast_confidence"
                ),

                "ai_summary": data.get(
                    "ai_summary",
                    ""
                ),

                # ─────────────────────
                # QUICK STATUS FLAGS
                # ─────────────────────
                "has_alerts": len(
                    data.get("alerts", [])
                ) > 0,

                "money_leaks_count": len(
                    data.get("money_leaks", [])
                ),

            })

        return {

            "success": True,

            "reports": reports,

        }

    except Exception as exc:

        logger.exception(
            "Failed to fetch reports"
        )

        raise HTTPException(
            status_code=500,
            detail=f"Failed to fetch reports: {exc}",
        )


# ─────────────────────────────────────────────
# SINGLE REPORT
# ─────────────────────────────────────────────
@router.get("/report/{report_id}")
async def get_report(report_id: str):
    """
    Fetch full report
    """

    try:

        supabase = get_supabase_admin()

        resp = (
            supabase
            .table("reports")
            .select("*")
            .eq("id", report_id)
            .limit(1)
            .execute()
        )

        rows = resp.data or []

        if not rows:
            raise HTTPException(
                status_code=404,
                detail="Report not found",
            )

        return rows[0]["report_data"]

    except HTTPException:
        raise

    except Exception as exc:

        logger.exception(
            "Failed to fetch report"
        )

        raise HTTPException(
            status_code=500,
            detail=f"Failed to fetch report: {exc}",
        )


@router.get("/test-email")
async def test_email():
    import requests, os
    resp = requests.post(
        "https://api.resend.com/emails",
        headers={
            "Authorization": f"Bearer {os.getenv('RESEND_API_KEY')}",
            "Content-Type": "application/json",
        },
        json={
            "from": "onboarding@resend.dev",
            "to": "varun.dataagentx@gmail.com",
            "subject": "DataAgent X Test Email",
            "html": "<h1>Email working! 🚀</h1>",
        }
    )
    return resp.json()






# ─────────────────────────────────────────────
# USAGE / PLAN
# ─────────────────────────────────────────────
@router.get("/usage/{user_id}")
async def get_usage(user_id: str):
    """
    Get user plan and usage stats
    """
    try:
        supabase = get_supabase_admin()

        resp = (
            supabase
            .table("usage")
            .select("*")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )

        rows = resp.data or []

        if not rows:
            # New user — return free plan defaults
            return {
                "user_id":        user_id,
                "plan":           "free",
                "analyses_used":  0,
                "analyses_limit": 3,
            }

        row = rows[0]

        return {
            "user_id":        user_id,
            "plan":           row.get("plan", "free"),
            "analyses_used":  row.get("analyses_used", 0),
            "analyses_limit": row.get("analyses_limit", 3),
        }

    except Exception as exc:
        logger.warning(f"Usage fetch failed: {exc}")
        # Don't crash — return free plan as fallback
        return {
            "user_id":        user_id,
            "plan":           "free",
            "analyses_used":  0,
            "analyses_limit": 3,
        }
