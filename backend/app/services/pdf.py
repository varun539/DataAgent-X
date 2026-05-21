# from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
# from reportlab.lib.styles import getSampleStyleSheet
# import os

# def generate_pdf(data):
#     os.makedirs("reports_pdf", exist_ok=True)

#     filename = f"reports_pdf/report_{data.get('target','data')}.pdf"
#     doc = SimpleDocTemplate(filename)

#     styles = getSampleStyleSheet()
#     elements = []

#     elements.append(Paragraph("📊 DataAgent X Report", styles["Title"]))
#     elements.append(Spacer(1, 12))

#     elements.append(Paragraph(f"Model: {data.get('model')}", styles["Normal"]))
#     elements.append(Paragraph(f"Target: {data.get('target')}", styles["Normal"]))
#     elements.append(Paragraph(f"Score: {data.get('metrics', {}).get('score')}", styles["Normal"]))

#     elements.append(Spacer(1, 12))

#     elements.append(Paragraph("💡 Insights:", styles["Heading2"]))
#     for i in data.get("insights", []):
#         elements.append(Paragraph(i, styles["Normal"]))

#     elements.append(Spacer(1, 12))

#     elements.append(Paragraph("🚀 Recommendations:", styles["Heading2"]))
#     for r in data.get("recommendations", []):
#         elements.append(Paragraph(r, styles["Normal"]))

#     doc.build(elements)

#     return filename

















"""
DataAgent X — pdf.py  (production-ready)
─────────────────────────────────────────
Generates a branded, fully-structured PDF report.

Improvements over v1:
  • Saves to /tmp (works on Render, Fly, Railway)
  • UUID filename — no collisions across concurrent users
  • Full metrics table (CV, train, test, gap, holdout)
  • Feature importance table with % bars (ASCII)
  • Insights + recommendations sections
  • Model comparison table if multiple models ran
  • Page numbers + footer
  • Returns (filepath, filename) tuple for clean routing
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime
from typing import Any

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (
    HRFlowable,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

# ──────────────────────────────────────────────
# BRAND COLORS
# ──────────────────────────────────────────────
_NAVY   = colors.HexColor("#0a0f1e")
_ACCENT = colors.HexColor("#6c8fff")
_LIGHT  = colors.HexColor("#f0f4ff")
_GRAY   = colors.HexColor("#8b93b0")
_WHITE  = colors.white
_GREEN  = colors.HexColor("#34d399")
_RED    = colors.HexColor("#f87171")
_AMBER  = colors.HexColor("#fbbf24")

# ──────────────────────────────────────────────
# STYLES
# ──────────────────────────────────────────────
_base   = getSampleStyleSheet()

_STYLES: dict[str, ParagraphStyle] = {
    "title": ParagraphStyle(
        "DXTitle",
        fontName="Helvetica-Bold",
        fontSize=22,
        textColor=_NAVY,
        alignment=TA_CENTER,
        spaceAfter=4,
    ),
    "subtitle": ParagraphStyle(
        "DXSubtitle",
        fontName="Helvetica",
        fontSize=11,
        textColor=_GRAY,
        alignment=TA_CENTER,
        spaceAfter=16,
    ),
    "h2": ParagraphStyle(
        "DXH2",
        fontName="Helvetica-Bold",
        fontSize=13,
        textColor=_NAVY,
        spaceBefore=16,
        spaceAfter=6,
    ),
    "body": ParagraphStyle(
        "DXBody",
        fontName="Helvetica",
        fontSize=10,
        textColor=colors.HexColor("#2c2c2a"),
        leading=15,
        spaceAfter=4,
    ),
    "small": ParagraphStyle(
        "DXSmall",
        fontName="Helvetica",
        fontSize=8,
        textColor=_GRAY,
        leading=12,
    ),
    "bullet": ParagraphStyle(
        "DXBullet",
        fontName="Helvetica",
        fontSize=10,
        textColor=colors.HexColor("#2c2c2a"),
        leading=15,
        leftIndent=12,
        spaceAfter=3,
        bulletIndent=0,
        bulletText="•",
    ),
}

# ──────────────────────────────────────────────
# TABLE STYLE HELPERS
# ──────────────────────────────────────────────

def _header_table_style(header_bg=_NAVY, header_fg=_WHITE) -> TableStyle:
    return TableStyle([
        ("BACKGROUND",   (0, 0), (-1, 0),  header_bg),
        ("TEXTCOLOR",    (0, 0), (-1, 0),  header_fg),
        ("FONTNAME",     (0, 0), (-1, 0),  "Helvetica-Bold"),
        ("FONTSIZE",     (0, 0), (-1, 0),  9),
        ("ROWBACKGROUNDS",(0, 1), (-1, -1), [_LIGHT, _WHITE]),
        ("FONTNAME",     (0, 1), (-1, -1), "Helvetica"),
        ("FONTSIZE",     (0, 1), (-1, -1), 9),
        ("ALIGN",        (0, 0), (-1, -1), "LEFT"),
        ("ALIGN",        (1, 0), (-1, -1), "CENTER"),
        ("VALIGN",       (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING",   (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING",(0, 0), (-1, -1), 5),
        ("LEFTPADDING",  (0, 0), (-1, -1), 8),
        ("GRID",         (0, 0), (-1, -1), 0.25, colors.HexColor("#d3d1c7")),
    ])


def _ascii_bar(val: float, width: int = 18) -> str:
    filled = int(val * width)
    return "█" * filled + "░" * (width - filled)


# ──────────────────────────────────────────────
# PAGE TEMPLATE (header / footer)
# ──────────────────────────────────────────────

def _on_page(canvas, doc):
    canvas.saveState()
    w, h = A4

    # Top accent line
    canvas.setFillColor(_ACCENT)
    canvas.rect(0, h - 4, w, 4, fill=1, stroke=0)

    # Footer
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(_GRAY)
    canvas.drawString(2 * cm, 1.2 * cm, "DataAgent X — Confidential")
    canvas.drawRightString(w - 2 * cm, 1.2 * cm, f"Page {doc.page}")

    canvas.restoreState()


# ══════════════════════════════════════════════
# PUBLIC API
# ══════════════════════════════════════════════

def generate_pdf(data: dict[str, Any]) -> tuple[str, str]:
    """
    Build a full PDF report from the analysis result dict.

    Parameters
    ----------
    data : dict
        The JSON-serialisable dict returned by /analyze/

    Returns
    -------
    (filepath, filename)
        filepath — absolute path on disk (pass to FileResponse)
        filename — suggested download name for Content-Disposition
    """
    session_id  = data.get("session_id", uuid.uuid4().hex[:8])
    target      = data.get("target", "target")
    model_name  = data.get("model", "Unknown")
    problem     = data.get("problem_type", "")
    industry    = data.get("industry", "general")
    confidence  = data.get("confidence", "")
    rows        = data.get("rows", 0)
    features    = data.get("features", 0)
    metrics     = data.get("metrics", {})
    feature_imp = data.get("feature_importance", [])
    insights    = data.get("insights", [])
    recs        = data.get("recommendations", [])
    ai_summary  = data.get("ai_summary", "")
    warnings    = data.get("warnings", [])
    all_models  = metrics.get("all_models", [])
    generated   = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")

    os.makedirs("/tmp/dataagentx_reports", exist_ok=True)
    filepath = f"/tmp/dataagentx_reports/report_{session_id}.pdf"
    filename = f"DataAgentX_Report_{target}_{session_id[:6]}.pdf"

    doc = SimpleDocTemplate(
        filepath,
        pagesize=A4,
        topMargin=2.2 * cm,
        bottomMargin=2.2 * cm,
        leftMargin=2 * cm,
        rightMargin=2 * cm,
    )

    elems: list[Any] = []
    S = _STYLES

    # ── Cover ─────────────────────────────────
    elems += [
        Spacer(1, 1.5 * cm),
        Paragraph("DataAgent X", S["title"]),
        Paragraph("AI-Powered Data Analysis Report", S["subtitle"]),
        HRFlowable(width="100%", thickness=1, color=_ACCENT, spaceAfter=12),
        Paragraph(f"Generated: {generated}", S["small"]),
        Paragraph(f"Session: {session_id}", S["small"]),
        Spacer(1, 0.6 * cm),
    ]

    # ── Dataset Overview ──────────────────────
    elems.append(Paragraph("Dataset Overview", S["h2"]))

    overview_data = [
        ["Field", "Value"],
        ["Target column",    target],
        ["Problem type",     problem.title()],
        ["Industry",         industry.title()],
        ["Rows analysed",    f"{rows:,}"],
        ["Features used",    str(features)],
        ["Best model",       model_name],
        ["Confidence",       confidence.upper()],
    ]

    conf_color = {"high": _GREEN, "medium": _AMBER, "low": _RED}.get(confidence, _GRAY)
    t = Table(overview_data, colWidths=[5 * cm, 11 * cm])
    style = _header_table_style()
    style.add("TEXTCOLOR", (1, 7), (1, 7), conf_color)
    style.add("FONTNAME",  (1, 7), (1, 7), "Helvetica-Bold")
    t.setStyle(style)
    elems += [t, Spacer(1, 0.4 * cm)]

    # ── AI Summary ────────────────────────────
    if ai_summary:
        elems.append(Paragraph("Executive Summary", S["h2"]))
        for line in ai_summary.split("\n"):
            line = line.strip()
            if line:
                elems.append(Paragraph(line, S["body"]))
        elems.append(Spacer(1, 0.4 * cm))

    # ── Model Metrics ─────────────────────────
    elems.append(Paragraph("Model Performance", S["h2"]))

    holdout = metrics.get("holdout", {})
    gap     = metrics.get("overfitting_gap", 0)
    gap_col = _GREEN if gap < 0.08 else _AMBER if gap < 0.15 else _RED

    perf_data = [["Metric", "Value"]]

    for key, label in [
        ("cv_mean",         "CV Score (mean)"),
        ("cv_std",          "CV Score (std)"),
        ("train_score",     "Train Score"),
        ("test_score",      "Test Score"),
        ("overfitting_gap", "Overfitting Gap"),
    ]:
        if key in metrics:
            perf_data.append([label, str(metrics[key])])

    for key, val in holdout.items():
        perf_data.append([key.upper(), str(val)])

    pt = Table(perf_data, colWidths=[8 * cm, 8 * cm])
    pstyle = _header_table_style()
    # Colour the gap row
    gap_row = next((i for i, r in enumerate(perf_data) if "Gap" in r[0]), None)
    if gap_row:
        pstyle.add("TEXTCOLOR", (1, gap_row), (1, gap_row), gap_col)
        pstyle.add("FONTNAME",  (1, gap_row), (1, gap_row), "Helvetica-Bold")
    pt.setStyle(pstyle)
    elems += [pt, Spacer(1, 0.4 * cm)]

    # ── Feature Importance ────────────────────
    if feature_imp:
        elems.append(Paragraph("Top Predictive Drivers", S["h2"]))
        fi_data = [["Driver", "Importance", "Relative Impact"]]
        for name, val in feature_imp:
            fi_data.append([
                name,
                f"{val:.1%}",
                _ascii_bar(val),
            ])
        fit = Table(fi_data, colWidths=[5 * cm, 3 * cm, 8 * cm])
        fit.setStyle(_header_table_style())
        elems += [fit, Spacer(1, 0.4 * cm)]

    # ── Model Comparison ─────────────────────
    if all_models and len(all_models) > 1:
        elems.append(Paragraph("Model Comparison", S["h2"]))
        mc_data = [["Model", "CV Mean", "CV Std", "Train", "Test", "Gap", "Status"]]
        for m in all_models:
            mc_data.append([
                m.get("model", ""),
                str(m.get("cv_mean", "")),
                str(m.get("cv_std", "")),
                str(m.get("train_score", "")),
                str(m.get("test_score", "")),
                str(m.get("overfitting_gap", "")),
                m.get("overfitting_status", ""),
            ])
        mct = Table(mc_data, colWidths=[3*cm, 2.5*cm, 2*cm, 2.5*cm, 2*cm, 2*cm, 2*cm])
        mct.setStyle(_header_table_style())
        elems += [mct, Spacer(1, 0.4 * cm)]

    # ── Insights ─────────────────────────────
    if insights:
        elems.append(Paragraph("Key Insights", S["h2"]))
        for ins in insights:
            elems.append(Paragraph(ins, S["bullet"]))
        elems.append(Spacer(1, 0.3 * cm))

    # ── Recommendations ───────────────────────
    if recs:
        elems.append(Paragraph("Recommendations", S["h2"]))
        for rec in recs:
            elems.append(Paragraph(rec, S["bullet"]))
        elems.append(Spacer(1, 0.3 * cm))

    # ── Warnings ─────────────────────────────
    if warnings:
        elems.append(Paragraph("Data Quality Warnings", S["h2"]))
        for w in warnings:
            elems.append(Paragraph(f"⚠  {w}", S["body"]))

    # ── Build ─────────────────────────────────
    doc.build(elems, onFirstPage=_on_page, onLaterPages=_on_page)

    return filepath, filename
