import csv
import io
import logging
import math
import re  
from datetime import datetime
from typing import List, Optional


from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse 
from pydantic import BaseModel
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (
    Paragraph, SimpleDocTemplate, Spacer,
    Table, TableStyle, HRFlowable,
)

from app.core.supabase import get_supabase_admin
from app.core.auth import get_current_user_id
from app.core.rate_limit import limiter
from app.routers.billing import check_usage_limit

router = APIRouter()
logger = logging.getLogger("dataagentx.export")



def _clean_answer_text(text: str) -> str:
    """
    Nuclear clean for AI answer text in PDF.
    Fixes ALL digit splitting patterns from GPT responses.
    
    Examples fixed:
    "$4,\n8\n8\n3"     → "$4,883"
    "$16,\n8\n1\n4"    → "$16,814"
    "$3,894.\n8\n6"    → "$3,894.86"
    "76.\n7"           → "76.7"
    """
    import re

    # Step 1 — join lines that are just single digits
    # This catches the core problem: GPT puts each digit on its own line
    # Pattern: a line ending with digit/comma, followed by line(s) of single digits
    
    # First pass: collapse "digit\ndigit" patterns aggressively
    # Run many times to catch nested splits
    for _ in range(30):
        # Fix: number, newline, single digit (the core GPT split bug)
        text = re.sub(r'(\d)\n(\d)', r'\1\2', text)
        # Fix: comma+newline+digit  "$4,\n8" → "$4,8"
        text = re.sub(r'(\d,)\n(\d)', r'\1\2', text)
        # Fix: dollar+digits+newline+digit  "$4\n8" → "$48"  
        text = re.sub(r'(\$\d+)\n(\d)', r'\1\2', text)
        # Fix: decimal point split "76.\n7" → "76.7"
        text = re.sub(r'(\d\.)\n(\d)', r'\1\2', text)
        # Fix: space between digits inside number "$4, 8 8 3" → "$4,883"
        text = re.sub(r'(\d,) (\d) (\d) (\d)', r'\1\2\3\4', text)
        text = re.sub(r'(\d,) (\d) (\d)', r'\1\2\3', text)
        text = re.sub(r'(\d\.) (\d) (\d)', r'\1\2\3', text)

    # Step 2 — fix remaining space-separated digit fragments
    # "$16, 8 1 4" → "$16,814"
    text = re.sub(r'(\$[\d,]+),\s+(\d+)\s+(\d+)\s+(\d+)', 
                  lambda m: m.group(1) + ',' + m.group(2) + m.group(3) + m.group(4), 
                  text)
    text = re.sub(r'(\$[\d,]+),\s+(\d+)\s+(\d+)', 
                  lambda m: m.group(1) + ',' + m.group(2) + m.group(3), 
                  text)

    # Step 3 — fix decimal splits "894. 8 6" → "894.86"
    text = re.sub(r'(\d+)\.\s+(\d)\s+(\d)', r'\1.\2\3', text)
    text = re.sub(r'(\d+)\.\s+(\d)', r'\1.\2', text)

    # Step 4 — convert **bold** markdown to PDF bold tags
    text = re.sub(r'\*\*(.*?)\*\*', r'<b>\1</b>', text)

    # Step 5 — replace rupee with $ 
    text = text.replace("₹", "$")

    # Step 6 — clean extra whitespace but preserve paragraph breaks
    text = re.sub(r'[ \t]+', ' ', text)       # multiple spaces → one
    text = re.sub(r'\n{3,}', '\n\n', text)    # max 2 newlines

    return text.strip()
    
# ─────────────────────────────────────────────
# MODELS           ← ADD THIS ENTIRE BLOCK
# ─────────────────────────────────────────────

class QAItem(BaseModel):
    question: str
    answer: str

class PDFRequest(BaseModel):
    qa_pairs: Optional[List[QAItem]] = []



# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────

def _safe(val, fallback="N/A"):
    if val is None:
        return fallback
    # Replace rupee symbol with plain text for PDF compatibility
    return str(val).replace("₹", "Rs.").replace("■", "")


def _section(elements, styles, title: str):
    elements.append(Spacer(1, 16))
    elements.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#e2e8f0")))
    elements.append(Spacer(1, 8))
    elements.append(Paragraph(f"<b>{title}</b>", styles["Heading2"]))
    elements.append(Spacer(1, 8))


# ─────────────────────────────────────────────
# PDF EXPORT — GET (no Q&A)
# ─────────────────────────────────────────────

@router.get("/risky-csv/{report_id}")
@limiter.limit("10/minute")
async def export_risky_csv(
    request: Request,
    report_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    try:
        supabase = get_supabase_admin()
        response = (
            supabase.table("reports")
            .select("*")
            .eq("id", report_id)
            .eq("user_id", current_user_id)
            .limit(1)
            .execute()
        )
        rows = response.data or []
        if not rows:
            raise HTTPException(status_code=404, detail="Report not found")

        report = rows[0].get("report_data") or {}
        if not isinstance(report, dict):
            report = {}

        # Prefer the full private tracking store; fall back to embedded data
        # for legacy reports that predate the risk_customer_tracking table.
        records: list = []
        try:
            from app.services.risk_tracking import load_risk_tracking

            records = load_risk_tracking(supabase, report_id, current_user_id) or []
        except Exception:
            records = []

        if not records:
            tracked = report.get("high_risk_customer_tracking")
            if isinstance(tracked, list):
                records = [r for r in tracked if isinstance(r, dict)]
            else:
                risky = (report.get("customer_segments") or {}).get("risky", []) or []
                records = [r for r in risky if isinstance(r, dict)]

        normalized: list = []
        for r in records:
            cid = str(r.get("id") or r.get("customer_id") or "").strip()
            if not cid or cid.lower() == "unknown":
                continue
            try:
                score = float(r.get("score", r.get("risk_score", 0)))
            except (TypeError, ValueError):
                continue
            if not math.isfinite(score):
                continue
            raw_days = r.get("inactive_days")
            try:
                days = int(raw_days) if raw_days is not None else None
            except (TypeError, ValueError, OverflowError):
                days = None
            reason = r.get("reason")
            reason = str(reason) if reason is not None else ""
            normalized.append((cid, score, days, reason))

        normalized.sort(key=lambda item: item[1], reverse=True)

        buf = io.StringIO()
        writer = csv.writer(buf, lineterminator="\n")
        writer.writerow(["customer_id", "risk_score", "inactive_days", "reason"])
        for cid, score, days, reason in normalized:
            writer.writerow([cid, score, days if days is not None else "", reason])

        csv_text = buf.getvalue()
        return StreamingResponse(
            io.BytesIO(csv_text.encode("utf-8")),
            media_type="text/csv",
            headers={
                "Content-Disposition":
                f'attachment; filename="risky-customers-{report_id[:8]}.csv"',
            },
        )

    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Risky CSV export failed")
        raise HTTPException(status_code=500, detail=f"Risky CSV export failed: {exc}")


@router.get("/pdf/{report_id}")
@limiter.limit("10/minute")
async def export_pdf_get(
    request: Request,
    report_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    return await _build_pdf(
        report_id,
        qa_pairs=[],
        user_id=current_user_id,
    )


# ─────────────────────────────────────────────
# PDF EXPORT — POST (with Q&A)
# ─────────────────────────────────────────────

@router.post("/pdf/{report_id}")
@limiter.limit("5/minute")
async def export_pdf_post(
    request: Request,
    report_id: str,
    body: PDFRequest,
    current_user_id: str = Depends(get_current_user_id),
):
    return await _build_pdf(
        report_id,
        qa_pairs=body.qa_pairs or [],
        user_id=current_user_id,
    )


# ─────────────────────────────────────────────
# CORE PDF BUILDER
# ─────────────────────────────────────────────

def _require_pdf_export_access(user_id: str) -> dict:
    """
    Verify that the authenticated user can access the product/export.

    Trial expiry is a full product lock. Paid Starter/Pro users are allowed
    to export historical reports even if their analysis quota is exhausted.
    """
    access = check_usage_limit(user_id)

    if access.get("trial_expired") is True:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "trial_expired",
                "message": (
                    "Your free trial has ended. "
                    "Choose a paid plan to export reports."
                ),
            },
        )

    if access.get("plan") == "unknown":
        raise HTTPException(
            status_code=403,
            detail={
                "error": "access_verification_failed",
                "message": (
                    "Unable to verify account access. Please try again."
                ),
            },
        )

    return access


async def _build_pdf(
    report_id: str,
    qa_pairs: list,
    user_id: str,
):
    try:
        _require_pdf_export_access(user_id)

        supabase = get_supabase_admin()
        response = (
            supabase.table("reports")
            .select("*")
            .eq("id", report_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        rows = response.data or []
        if not rows:
            raise HTTPException(status_code=404, detail="Report not found")

        report = rows[0]["report_data"]

        if len(qa_pairs) > 25:
            raise HTTPException(
                status_code=400,
                detail="Too many Q&A items. Maximum 25 per PDF.",
            )

        buffer = io.BytesIO()
        doc = SimpleDocTemplate(
            buffer,
            pagesize=letter,
            rightMargin=48,
            leftMargin=48,
            topMargin=48,
            bottomMargin=36,
        )

        styles = getSampleStyleSheet()

        # Custom styles
        styles.add(ParagraphStyle(
            name="SmallGrey",
            parent=styles["Normal"],
            fontSize=8,
            textColor=colors.HexColor("#94a3b8"),
        ))
        styles.add(ParagraphStyle(
            name="TableCell",
            parent=styles["Normal"],
            fontSize=9,
            leading=13,
        ))
        styles.add(ParagraphStyle(
            name="QQuestion",
            parent=styles["Normal"],
            fontSize=10,
            fontName="Helvetica-Bold",
            textColor=colors.HexColor("#4F46E5"),
            spaceAfter=4,
        ))
        
        styles.add(ParagraphStyle(
            name="QAnswer",
            parent=styles["Normal"],
            fontSize=9,
            leading=14,          # ← increased line height
            textColor=colors.HexColor("#1e293b"),
            spaceAfter=3,
            leftIndent=8,   
            wordWrap='LTR', # ← slight indent for answers
        ))

        elements = []
        currency = _safe(report.get("currency", ""), "")

        # ── HEADER ──────────────────────────────
        elements.append(Paragraph(
            "<b>DataAgent X</b> · Executive Intelligence Report",
            styles["Title"],
        ))
        elements.append(Spacer(1, 4))
        elements.append(Paragraph(
            f"Generated: {datetime.utcnow().strftime('%d %B %Y')}",
            styles["SmallGrey"],
        ))
        elements.append(Spacer(1, 20))

        # ── AI EXECUTIVE SUMMARY ─────────────────
        _section(elements, styles, "AI Executive Summary")
        ai_summary = _safe(report.get("ai_summary", "No AI summary available."))
        elements.append(Paragraph(ai_summary, styles["BodyText"]))

        # ── KPI SNAPSHOT ─────────────────────────
        _section(elements, styles, "KPI Snapshot")

        retention = report.get("retention_metrics", {}) or {}
        overview  = (report.get("overview", {}) or {}).get("kpis", {}) or {}
        forecast  = report.get("monthly_revenue_forecast", 0)
        aov       = report.get("average_order_value", 0)
        churn     = report.get("predicted_churn_risk", 0)
        repeat    = report.get("repeat_customer_rate", 0)
        health    = report.get("customer_health_score",
                    retention.get("customer_health_score", "N/A"))

        kpi_data = [
            ["Metric", "Value"],
            ["Monthly Revenue Forecast",
             f"{currency} {round(float(forecast), 2):,}" if forecast else "N/A"],
            ["Average Order Value",
             f"{currency} {round(float(aov), 2):,}" if aov else "N/A"],
            ["Churn Risk",       f"{churn}%"],
            ["Repeat Customer Rate", f"{repeat}%"],
            ["Customer Health Score", f"{health}%"],
            ["High Risk Customers",
             str(retention.get("high_risk_customers", "N/A"))],
            ["Top Revenue Driver",
             _safe(overview.get("top_driver", "Unknown"))],
        ]

        kpi_table = Table(kpi_data, colWidths=[240, 220])
        kpi_table.setStyle(TableStyle([
            ("BACKGROUND",    (0, 0), (-1, 0),  colors.HexColor("#4F46E5")),
            ("TEXTCOLOR",     (0, 0), (-1, 0),  colors.white),
            ("FONTNAME",      (0, 0), (-1, 0),  "Helvetica-Bold"),
            ("FONTSIZE",      (0, 0), (-1, 0),  10),
            ("BOTTOMPADDING", (0, 0), (-1, 0),  10),
            ("TOPPADDING",    (0, 0), (-1, 0),  10),
            ("BACKGROUND",    (0, 1), (-1, -1), colors.HexColor("#f8fafc")),
            ("ROWBACKGROUNDS",(0, 1), (-1, -1),
             [colors.HexColor("#f8fafc"), colors.white]),
            ("GRID",          (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
            ("FONTSIZE",      (0, 1), (-1, -1), 9),
            ("TOPPADDING",    (0, 1), (-1, -1), 7),
            ("BOTTOMPADDING", (0, 1), (-1, -1), 7),
            ("LEFTPADDING",   (0, 0), (-1, -1), 10),
        ]))
        elements.append(kpi_table)

        # ── AT-RISK CUSTOMERS ────────────────────
        risky = (report.get("customer_segments", {}) or {}).get("risky", []) or []
        if risky:
            _section(elements, styles, "At-Risk Customers")
            risk_data = [["Customer ID", "Churn Risk", "Inactive Days", "Reason"]]
            for c in risky[:8]:
                risk_data.append([
                    _safe(c.get("id", "Unknown")),
                    f"{round(float(c.get('score', 0)) * 100, 1)}%",
                    str(c.get("inactive_days", "N/A")),
                    _safe(c.get("reason", "Declining activity"))[:60],
                ])
            risk_table = Table(risk_data, colWidths=[90, 70, 80, 220])
            risk_table.setStyle(TableStyle([
                ("BACKGROUND",    (0, 0), (-1, 0),  colors.HexColor("#ef4444")),
                ("TEXTCOLOR",     (0, 0), (-1, 0),  colors.white),
                ("FONTNAME",      (0, 0), (-1, 0),  "Helvetica-Bold"),
                ("FONTSIZE",      (0, 0), (-1, -1), 8),
                ("GRID",          (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
                ("ROWBACKGROUNDS",(0, 1), (-1, -1),
                 [colors.HexColor("#fff5f5"), colors.white]),
                ("TOPPADDING",    (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING",   (0, 0), (-1, -1), 8),
            ]))
            elements.append(risk_table)

        # ── VIP CUSTOMERS ────────────────────────
        loyal = (report.get("customer_segments", {}) or {}).get("loyal", []) or []
        if loyal:
            _section(elements, styles, "VIP Customers")
            vip_data = [["Customer ID", "Total Spend", "Orders", "VIP Score"]]
            for c in loyal[:8]:
                spend = c.get("total_spend", 0)
                vip_data.append([
                    _safe(c.get("id", "Unknown")),
                    f"{currency} {round(float(spend), 2):,}" if spend else "N/A",
                    str(c.get("orders", "N/A")),
                    str(round(float(c.get("vip_score", 0)), 1)),
                ])
            vip_table = Table(vip_data, colWidths=[120, 130, 80, 130])
            vip_table.setStyle(TableStyle([
                ("BACKGROUND",    (0, 0), (-1, 0),  colors.HexColor("#f59e0b")),
                ("TEXTCOLOR",     (0, 0), (-1, 0),  colors.white),
                ("FONTNAME",      (0, 0), (-1, 0),  "Helvetica-Bold"),
                ("FONTSIZE",      (0, 0), (-1, -1), 8),
                ("GRID",          (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
                ("ROWBACKGROUNDS",(0, 1), (-1, -1),
                 [colors.HexColor("#fffbeb"), colors.white]),
                ("TOPPADDING",    (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING",   (0, 0), (-1, -1), 8),
            ]))
            elements.append(vip_table)

        # ── GROWTH DRIVERS ───────────────────────
        feature_imp = report.get("feature_importance", []) or []
        if feature_imp:
            _section(elements, styles, "Growth Drivers")
            driver_data = [["Driver", "Impact"]]
            for item in feature_imp[:6]:
                if isinstance(item, dict):
                    name = item.get("feature", "Unknown")
                    val  = item.get("importance", 0)
                else:
                    name, val = item[0], item[1]
                driver_data.append([
                    _safe(name),
                    f"{round(float(val) * 100, 1)}%",
                ])
            driver_table = Table(driver_data, colWidths=[300, 160])
            driver_table.setStyle(TableStyle([
                ("BACKGROUND",    (0, 0), (-1, 0),  colors.HexColor("#4F46E5")),
                ("TEXTCOLOR",     (0, 0), (-1, 0),  colors.white),
                ("FONTNAME",      (0, 0), (-1, 0),  "Helvetica-Bold"),
                ("FONTSIZE",      (0, 0), (-1, -1), 9),
                ("GRID",          (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
                ("ROWBACKGROUNDS",(0, 1), (-1, -1),
                 [colors.HexColor("#f5f3ff"), colors.white]),
                ("TOPPADDING",    (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ("LEFTPADDING",   (0, 0), (-1, -1), 10),
            ]))
            elements.append(driver_table)

        # ── MONEY LEAKS ──────────────────────────
        money_leaks = report.get("money_leaks", []) or []
        if money_leaks:
            _section(elements, styles, "Money Leak Detection")
            for leak in money_leaks[:5]:
                sev   = _safe(leak.get("severity", "low")).upper()
                title = _safe(leak.get("title", ""))
                msg   = _safe(leak.get("message", ""))
                color = "#ef4444" if sev == "HIGH" else "#f59e0b" if sev == "MEDIUM" else "#22c55e"
                elements.append(Paragraph(
                    f'<font color="{color}"><b>[{sev}]</b></font> <b>{title}</b>',
                    styles["BodyText"],
                ))
                elements.append(Paragraph(msg, styles["SmallGrey"]))
                elements.append(Spacer(1, 6))

        # ── AI RECOMMENDATIONS ───────────────────
        recommendations = report.get("recommendations", []) or []
        if recommendations:
            _section(elements, styles, "AI Recommendations")
            for item in recommendations[:6]:
                elements.append(Paragraph(f"• {_safe(item)}", styles["BodyText"]))
                elements.append(Spacer(1, 5))

         # ── AI COPILOT Q&A ───────────────────────
    
        if qa_pairs:
            _section(elements, styles, "AI Copilot Insights")
            elements.append(Paragraph(
                "Questions and answers from your AI Business Copilot session:",
                styles["SmallGrey"],
            ))
            elements.append(Spacer(1, 10))

            for i, qa in enumerate(qa_pairs):

                # Question
                elements.append(Paragraph(
                    f"Q{i+1}: {_safe(qa.question)}",
                    styles["QQuestion"],
                ))

                # Clean answer first
                answer_text = _clean_answer_text(_safe(qa.answer))

                # Simply split by newlines — no numbered list detection
                # (numbered list detection was breaking $3,894.86 → 8, 6)
                paragraphs = [p.strip() for p in answer_text.split('\n') if p.strip()]

                for para in paragraphs:
                    # Convert **bold** markdown to PDF tags
                    para = re.sub(r'\*\*(.*?)\*\*', r'<b>\1</b>', para)
                    # Skip empty
                    if not para:
                        continue
                    elements.append(Paragraph(para, styles["QAnswer"]))

                elements.append(Spacer(1, 12))

        # ── FOOTER ──────────────────────────────
        elements.append(Spacer(1, 24))
        elements.append(HRFlowable(
            width="100%", thickness=0.5,
            color=colors.HexColor("#e2e8f0")
        ))
        elements.append(Spacer(1, 6))
        elements.append(Paragraph(
            "Generated by DataAgent X · dataagentx.app · Confidential",
            styles["SmallGrey"],
        ))

        # ── BUILD ────────────────────────────────
        doc.build(elements)
        buffer.seek(0)

        return StreamingResponse(
            buffer,
            media_type="application/pdf",
            headers={
                "Content-Disposition":
                f"attachment; filename=dataagentx-report-{report_id[:8]}.pdf"
            },
        )

    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("PDF export failed")
        raise HTTPException(status_code=500, detail=f"PDF export failed: {exc}")




        
