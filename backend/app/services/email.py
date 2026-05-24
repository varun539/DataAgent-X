"""
app/services/email.py
Production email using Resend API (free tier: 3,000 emails/month).
"""
import os
import logging
from typing import Any

import requests

logger = logging.getLogger("dataagentx.email")

RESEND_API_KEY = os.getenv("RESEND_API_KEY")
FROM_EMAIL = os.getenv("FROM_EMAIL", "DataAgent X <onboarding@resend.dev>")
DASHBOARD_URL = os.getenv("FRONTEND_URL", "https://www.dataagentx.app")


def send_email(to: str, subject: str, html: str) -> dict[str, Any]:
    """Send HTML email via Resend."""
    if not RESEND_API_KEY:
        logger.error("RESEND_API_KEY not set — skipping email")
        return {}

    try:
        resp = requests.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {RESEND_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "from": FROM_EMAIL,
                "to": [to],
                "subject": subject,
                "html": html,
            },
            timeout=30,
        )
        resp.raise_for_status()
        data = resp.json()
        logger.info("Email sent to %s id=%s", to, data.get("id"))
        return data
    except Exception as exc:
        logger.error("Email failed to %s: %s", to, exc)
        return {}


def build_weekly_html(report: dict, shop: str) -> str:
    """Builds dark professional weekly digest email."""

    forecast  = report.get("monthly_revenue_forecast", 0) or 0
    aov       = report.get("average_order_value", 0) or 0
    churn     = report.get("predicted_churn_risk", 0) or 0
    repeat    = report.get("repeat_customer_rate", 0) or 0
    health    = report.get("customer_health_score", 0) or 0
    summary   = report.get("ai_summary", "Your weekly intelligence report is ready.")
    leaks     = report.get("money_leaks", []) or []
    risky     = (report.get("customer_segments") or {}).get("risky", []) or []
    currency  = report.get("currency", "$")

    # Money leaks HTML
    alerts_html = ""
    for leak in leaks[:3]:
        color = (
            "#ef4444" if leak.get("severity") == "high"
            else "#f59e0b" if leak.get("severity") == "medium"
            else "#10b981"
        )
        alerts_html += f"""
        <div style="border-left:3px solid {color};padding-left:12px;margin-bottom:12px;">
            <p style="margin:0;font-size:14px;font-weight:700;color:#e2e8f0;">{leak.get('title','')}</p>
            <p style="margin:4px 0 0;font-size:13px;color:#94a3b8;">{leak.get('message','')}</p>
        </div>"""

    if not alerts_html:
        alerts_html = '<p style="margin:0;font-size:13px;color:#64748b;">No critical issues detected this week.</p>'

    # At-risk customers HTML
    risky_html = ""
    for c in risky[:5]:
        cid   = c.get("id", "Unknown")
        score = round((c.get("score") or 0) * 100)
        risky_html += f"""
        <tr>
            <td style="padding:8px 0;font-size:13px;color:#e2e8f0;border-bottom:1px solid #1e293b;">{cid}</td>
            <td style="padding:8px 0;font-size:13px;color:#ef4444;text-align:right;border-bottom:1px solid #1e293b;font-weight:700;">{score}% risk</td>
        </tr>"""

    if not risky_html:
        risky_html = '<tr><td colspan="2" style="padding:8px 0;font-size:13px;color:#64748b;">No high-risk customers detected.</td></tr>'

    return """<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>Weekly Intelligence — DataAgent X</title>
</head>
<body style="margin:0;padding:0;background:#0a0a0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:40px 20px;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

  <!-- HEADER -->
  <tr><td style="padding-bottom:32px;">
    <p style="margin:0;font-size:12px;font-weight:800;color:#6366f1;text-transform:uppercase;letter-spacing:2px;">DataAgent X</p>
    <h1 style="margin:8px 0 0;font-size:22px;font-weight:800;color:#ffffff;">Weekly Intelligence Report</h1>
    <p style="margin:4px 0 0;font-size:14px;color:#64748b;">{shop}</p>
  </td></tr>

  <!-- AI SUMMARY -->
  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:24px;">
    <p style="margin:0;font-size:15px;line-height:1.6;color:#e2e8f0;font-style:italic;">{summary}</p>
  </td></tr>
  <tr><td style="height:16px;"></td></tr>

  <!-- KPI ROW 1 -->
  <tr><td>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td width="48%" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:20px;">
        <p style="margin:0;font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;letter-spacing:1px;">Revenue Forecast</p>
        <p style="margin:8px 0 0;font-size:24px;font-weight:800;color:#ffffff;">{currency}{forecast:,.0f}</p>
      </td>
      <td width="4%"></td>
      <td width="48%" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:20px;">
        <p style="margin:0;font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;letter-spacing:1px;">Churn Risk</p>
        <p style="margin:8px 0 0;font-size:24px;font-weight:800;color:#ef4444;">{churn:.1f}%</p>
      </td>
    </tr>
    </table>
  </td></tr>
  <tr><td style="height:12px;"></td></tr>

  <!-- KPI ROW 2 -->
  <tr><td>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td width="48%" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:20px;">
        <p style="margin:0;font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;letter-spacing:1px;">Avg Order Value</p>
        <p style="margin:8px 0 0;font-size:24px;font-weight:800;color:#ffffff;">{currency}{aov:,.0f}</p>
      </td>
      <td width="4%"></td>
      <td width="48%" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:20px;">
        <p style="margin:0;font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;letter-spacing:1px;">Repeat Rate</p>
        <p style="margin:8px 0 0;font-size:24px;font-weight:800;color:#10b981;">{repeat:.1f}%</p>
      </td>
    </tr>
    </table>
  </td></tr>
  <tr><td style="height:12px;"></td></tr>

  <!-- HEALTH SCORE -->
  <tr><td style="background:rgba(99,102,241,0.08);border:1px solid rgba(99,102,241,0.2);border-radius:16px;padding:20px;">
    <p style="margin:0;font-size:11px;color:#6366f1;text-transform:uppercase;font-weight:700;letter-spacing:1px;">Customer Health Score</p>
    <p style="margin:8px 0 0;font-size:28px;font-weight:800;color:#ffffff;">{health:.1f}%</p>
  </td></tr>
  <tr><td style="height:16px;"></td></tr>

  <!-- MONEY LEAKS -->
  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:24px;">
    <p style="margin:0 0 16px;font-size:12px;color:#64748b;text-transform:uppercase;font-weight:800;letter-spacing:1px;">⚠️ Money Leaks</p>
    {alerts_html}
  </td></tr>
  <tr><td style="height:16px;"></td></tr>

  <!-- AT RISK CUSTOMERS -->
  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:24px;">
    <p style="margin:0 0 16px;font-size:12px;color:#64748b;text-transform:uppercase;font-weight:800;letter-spacing:1px;">🚨 At-Risk Customers</p>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      {risky_html}
    </table>
  </td></tr>
  <tr><td style="height:24px;"></td></tr>

  <!-- CTA -->
  <tr><td align="center">
    <a href="{dashboard_url}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:10px;font-size:14px;font-weight:700;">View Full Report →</a>
  </td></tr>
  <tr><td style="height:24px;"></td></tr>

  <!-- FOOTER -->
  <tr><td style="text-align:center;padding-top:16px;border-top:1px solid #1e293b;">
    <p style="margin:0;font-size:12px;color:#475569;">DataAgent X · AI Commerce Intelligence</p>
    <p style="margin:4px 0 0;font-size:12px;color:#475569;">You connected {shop} to DataAgent X.</p>
  </td></tr>

</table>
</td></tr>
</table>
</body>
</html>""".format(
        shop=shop,
        summary=summary,
        currency=currency,
        forecast=float(forecast),
        churn=float(churn),
        aov=float(aov),
        repeat=float(repeat),
        health=float(health),
        alerts_html=alerts_html,
        risky_html=risky_html,
        dashboard_url=DASHBOARD_URL,
    )
