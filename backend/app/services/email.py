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
FROM_EMAIL = os.getenv("FROM_EMAIL", "DataAgent X <alerts@dataagentx.com>")


def send_email(to: str, subject: str, html: str) -> dict[str, Any]:
    """
    Send HTML email via Resend.
    Raises on failure so caller can catch and log.
    """
    if not RESEND_API_KEY:
        raise RuntimeError("RESEND_API_KEY not set in environment")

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
    logger.info(f"Email sent to {to}, id={data.get('id')}")
    return data


def build_weekly_html(report: dict, shop: str, dashboard_url: str) -> str:
    """
    Builds a dark, professional weekly digest email.
    """
    kpis = report.get("metrics", {})
    forecast = report.get("monthly_revenue_forecast", 0)
    aov = report.get("average_order_value", 0)
    churn = report.get("predicted_churn_risk", 0)
    repeat = report.get("repeat_customer_rate", 0)
    summary = report.get("ai_summary", "Your weekly intelligence report is ready.")
    leaks = report.get("money_leaks", [])
    risky = report.get("customer_segments", {}).get("risky", [])

    # Build alerts HTML
    alerts_html = ""
    for leak in leaks[:3]:
        color = "#ef4444" if leak["severity"] == "high" else "#f59e0b" if leak["severity"] == "medium" else "#10b981"
        alerts_html += f"""
        <div style="border-left: 3px solid {color}; padding-left: 12px; margin-bottom: 12px;">
            <p style="margin: 0; font-size: 14px; font-weight: 700; color: #e2e8f0;">{leak['title']}</p>
            <p style="margin: 4px 0 0; font-size: 13px; color: #94a3b8;">{leak['message']}</p>
        </div>
        """

    risky_html = ""
    for c in risky[:3]:
        risky_html += f"""
        <tr>
            <td style="padding: 8px 0; font-size: 13px; color: #e2e8f0; border-bottom: 1px solid #1e293b;">{c['id']}</td>
            <td style="padding: 8px 0; font-size: 13px; color: #ef4444; text-align: right; border-bottom: 1px solid #1e293b; font-weight: 700;">{round(c['score']*100)}% risk</td>
        </tr>
        """

    # Use .format() instead of f-string for the big template to avoid bracket issues
    return """<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Weekly Report</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0a0a0f; color: #e2e8f0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        <table width="100%" max-width="600" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px;">
          
          <!-- HEADER -->
          <tr>
            <td style="padding-bottom: 32px;">
              <p style="margin: 0; font-size: 12px; font-weight: 800; color: #6366f1; text-transform: uppercase; letter-spacing: 2px;">DataAgent X</p>
              <h1 style="margin: 8px 0 0; font-size: 22px; font-weight: 800; color: #ffffff;">Weekly Intelligence</h1>
              <p style="margin: 4px 0 0; font-size: 14px; color: #64748b;">{shop}</p>
            </td>
          </tr>

          <!-- AI SUMMARY -->
          <tr>
            <td style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 24px; margin-bottom: 16px;">
              <p style="margin: 0; font-size: 15px; line-height: 1.6; color: #e2e8f0; font-style: italic;">{summary}</p>
            </td>
          </tr>
          <tr><td style="height: 16px;"></td></tr>

          <!-- KPIS -->
          <tr>
            <td>
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="48%" style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 20px; margin-right: 4%;">
                    <p style="margin: 0; font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; letter-spacing: 1px;">Revenue Forecast</p>
                    <p style="margin: 8px 0 0; font-size: 24px; font-weight: 800; color: #ffffff;">₹{forecast:,.0f}</p>
                  </td>
                  <td width="4%"></td>
                  <td width="48%" style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 20px;">
                    <p style="margin: 0; font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; letter-spacing: 1px;">Churn Risk</p>
                    <p style="margin: 8px 0 0; font-size: 24px; font-weight: 800; color: #ef4444;">{churn}%</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr><td style="height: 16px;"></td></tr>
          <tr>
            <td>
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="48%" style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 20px; margin-right: 4%;">
                    <p style="margin: 0; font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; letter-spacing: 1px;">AOV</p>
                    <p style="margin: 8px 0 0; font-size: 24px; font-weight: 800; color: #ffffff;">₹{aov:,.0f}</p>
                  </td>
                  <td width="4%"></td>
                  <td width="48%" style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 20px;">
                    <p style="margin: 0; font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; letter-spacing: 1px;">Repeat Rate</p>
                    <p style="margin: 8px 0 0; font-size: 24px; font-weight: 800; color: #10b981;">{repeat}%</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr><td style="height: 16px;"></td></tr>

          <!-- ALERTS -->
          <tr>
            <td style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 24px;">
              <p style="margin: 0 0 16px; font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 800; letter-spacing: 1px;">Money Leaks</p>
              {alerts_html}
            </td>
          </tr>
          <tr><td style="height: 16px;"></td></tr>

          <!-- CHURN TABLE -->
          <tr>
            <td style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 24px;">
              <p style="margin: 0 0 16px; font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 800; letter-spacing: 1px;">At-Risk Customers</p>
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                {risky_html}
              </table>
            </td>
          </tr>
          <tr><td style="height: 24px;"></td></tr>

          <!-- CTA -->
          <tr>
            <td align="center">
              <a href="{dashboard_url}" style="display: inline-block; background: #6366f1; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 10px; font-size: 14px; font-weight: 700;">Open Dashboard →</a>
            </td>
          </tr>
          <tr>
            <td style="padding-top: 24px; text-align: center;">
              <p style="margin: 0; font-size: 12px; color: #475569;">You're receiving this because you connected {shop} to DataAgent X.</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>""".format(
        shop=shop,
        summary=summary,
        forecast=forecast,
        churn=churn,
        aov=aov,
        repeat=repeat,
        alerts_html=alerts_html if alerts_html else '<p style="margin:0; font-size:13px; color:#64748b;">No critical issues detected.</p>',
        risky_html=risky_html if risky_html else '<tr><td style="padding: 8px 0; font-size: 13px; color: #64748b;">No high-risk customers detected.</td></tr>',
        dashboard_url=dashboard_url,
    )