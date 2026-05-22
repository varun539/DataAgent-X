from __future__ import annotations

import io
import logging
from datetime import datetime

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.lib.styles import getSampleStyleSheet

from app.core.supabase import get_supabase_admin

router = APIRouter()

logger = logging.getLogger("dataagentx.export")


# ─────────────────────────────────────────────
# PDF EXPORT
# ─────────────────────────────────────────────

@router.get("/pdf/{report_id}")
async def export_pdf(report_id: str):

    try:

        supabase = get_supabase_admin()

        response = (
            supabase
            .table("reports")
            .select("*")
            .eq("id", report_id)
            .limit(1)
            .execute()
        )

        rows = response.data or []

        if not rows:
            raise HTTPException(
                status_code=404,
                detail="Report not found",
            )

        report = rows[0]["report_data"]

        # ─────────────────────────────────────
        # PDF BUFFER
        # ─────────────────────────────────────

        buffer = io.BytesIO()

        doc = SimpleDocTemplate(
            buffer,
            pagesize=letter,
            rightMargin=40,
            leftMargin=40,
            topMargin=40,
            bottomMargin=30,
        )

        styles = getSampleStyleSheet()

        elements = []

        # ─────────────────────────────────────
        # TITLE
        # ─────────────────────────────────────

        title = Paragraph(
            "<b>DataAgent X Executive Intelligence Report</b>",
            styles["Title"],
        )

        elements.append(title)

        elements.append(Spacer(1, 18))

        generated = datetime.utcnow().strftime(
            "%d %B %Y"
        )

        elements.append(
            Paragraph(
                f"Generated: {generated}",
                styles["Normal"],
            )
        )

        elements.append(Spacer(1, 20))

        # ─────────────────────────────────────
        # AI SUMMARY
        # ─────────────────────────────────────

        ai_summary = report.get(
            "ai_summary",
            "No AI summary available.",
        )

        elements.append(
            Paragraph(
                "<b>AI Executive Summary</b>",
                styles["Heading2"],
            )
        )

        elements.append(
            Paragraph(
                ai_summary,
                styles["BodyText"],
            )
        )

        elements.append(Spacer(1, 20))

        # ─────────────────────────────────────
        # KPI TABLE
        # ─────────────────────────────────────

        retention = report.get(
            "retention_metrics",
            {},
        )

        overview = (
            report.get("overview", {})
            .get("kpis", {})
        )

        forecast = report.get(
            "monthly_revenue_forecast",
            0,
        )

        table_data = [

            ["Metric", "Value"],

            [
                "Revenue Forecast",
                f"{report.get('currency', '')} {forecast}",
            ],

            [
                "Customer Health Score",
                str(
                    retention.get(
                        "customer_health_score",
                        "N/A",
                    )
                ),
            ],

            [
                "Repeat Customer Rate",
                str(
                    retention.get(
                        "repeat_customer_rate",
                        "N/A",
                    )
                ),
            ],

            [
                "High Risk Customers",
                str(
                    retention.get(
                        "high_risk_customers",
                        "N/A",
                    )
                ),
            ],

            [
                "Top Driver",
                str(
                    overview.get(
                        "top_driver",
                        "Unknown",
                    )
                ),
            ],
        ]

        table = Table(
            table_data,
            colWidths=[220, 220],
        )

        table.setStyle(

            TableStyle([

                (
                    "BACKGROUND",
                    (0, 0),
                    (-1, 0),
                    colors.HexColor("#4F46E5"),
                ),

                (
                    "TEXTCOLOR",
                    (0, 0),
                    (-1, 0),
                    colors.white,
                ),

                (
                    "GRID",
                    (0, 0),
                    (-1, -1),
                    1,
                    colors.grey,
                ),

                (
                    "FONTNAME",
                    (0, 0),
                    (-1, 0),
                    "Helvetica-Bold",
                ),

                (
                    "BOTTOMPADDING",
                    (0, 0),
                    (-1, 0),
                    10,
                ),

                (
                    "BACKGROUND",
                    (0, 1),
                    (-1, -1),
                    colors.HexColor("#F8FAFC"),
                ),
            ])
        )

        elements.append(
            Paragraph(
                "<b>KPI Snapshot</b>",
                styles["Heading2"],
            )
        )

        elements.append(table)

        elements.append(Spacer(1, 24))

        # ─────────────────────────────────────
        # INSIGHTS
        # ─────────────────────────────────────

        insights = report.get(
            "insights",
            []
        )

        if insights:

            elements.append(
                Paragraph(
                    "<b>Business Insights</b>",
                    styles["Heading2"],
                )
            )

            for item in insights[:10]:

                elements.append(
                    Paragraph(
                        f"• {item}",
                        styles["BodyText"],
                    )
                )

                elements.append(
                    Spacer(1, 6)
                )

        elements.append(Spacer(1, 20))

        # ─────────────────────────────────────
        # RECOMMENDATIONS
        # ─────────────────────────────────────

        recommendations = report.get(
            "recommendations",
            []
        )

        if recommendations:

            elements.append(
                Paragraph(
                    "<b>AI Recommendations</b>",
                    styles["Heading2"],
                )
            )

            for item in recommendations[:10]:

                elements.append(
                    Paragraph(
                        f"• {item}",
                        styles["BodyText"],
                    )
                )

                elements.append(
                    Spacer(1, 6)
                )

        # ─────────────────────────────────────
        # BUILD PDF
        # ─────────────────────────────────────

        doc.build(elements)

        buffer.seek(0)

        return StreamingResponse(

            buffer,

            media_type="application/pdf",

            headers={
                "Content-Disposition":
                f"attachment; filename=report_{report_id}.pdf"
            },
        )

    except HTTPException:
        raise

    except Exception as exc:

        logger.exception(
            "PDF export failed"
        )

        raise HTTPException(
            status_code=500,
            detail=f"PDF export failed: {exc}",
        )
