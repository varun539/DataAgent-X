"""
app/services/email.py
Production email using Resend API (free tier: 3,000 emails/month).
"""
from __future__ import annotations

import os
import logging
from typing import Any

import requests

logger = logging.getLogger("dataagentx.email")

RESEND_API_KEY = os.getenv("RESEND_API_KEY")
FROM_EMAIL     = os.getenv("FROM_EMAIL", "DataAgent X <hello@dataagentx.app>")
DASHBOARD_URL  = os.getenv("FRONTEND_URL", "https://www.dataagentx.app")


def send_email(to_email: str, subject: str, html_content: str) -> dict[str, Any]:
    """Send HTML email via Resend."""
    if not RESEND_API_KEY:
        logger.error("RESEND_API_KEY not set — skipping email")
        return {}

    try:
        resp = requests.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {RESEND_API_KEY}",
                "Content-Type":  "application/json",
            },
            json={
                "from":    FROM_EMAIL,
                "to":      [to_email],
                "subject": subject,
                "html":    html_content,
            },
            timeout=30,
        )
        if not resp.ok:
            logger.error(
                "Resend rejected email request: status=%s body=%s",
                resp.status_code,
                (resp.text or "")[:500],
            )
        resp.raise_for_status()
        data = resp.json()
        logger.info("Email sent to %s id=%s", to_email, data.get("id"))
        return data
    except Exception as exc:
        logger.error("Email failed to %s: %s", to_email, exc)
        return {}


def send_churn_alert_email(
    to_email: str,
    shop: str,
    high_risk_customers: list,
    churn_risk: float,
    total_high_risk_count: int | None = None,
) -> dict[str, Any]:
    """Send daily churn alert email for Pro users."""

    if not high_risk_customers:
        return {}

    # Report the full population when supplied, while listing at most 10.
    try:
        displayed_total = (
            len(high_risk_customers)
            if total_high_risk_count is None
            else max(0, int(total_high_risk_count))
        )
    except (TypeError, ValueError):
        displayed_total = len(high_risk_customers)

    # Build customer rows
    rows_html = ""
    for c in high_risk_customers[:10]:
        cid   = c.get("id") or c.get("customer_id", "Unknown")
        score = round((c.get("score") or c.get("churn_risk") or 0) * 100)
        rows_html += f"""
        <tr>
            <td style="padding:10px 0;font-size:13px;color:#e2e8f0;
                border-bottom:1px solid #1e293b;">{cid}</td>
            <td style="padding:10px 0;font-size:13px;color:#ef4444;
                font-weight:700;text-align:right;
                border-bottom:1px solid #1e293b;">{score}% risk</td>
        </tr>"""

    html = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#0a0a0f;
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:40px 20px;">
<table width="100%" cellpadding="0" cellspacing="0" border="0"
  style="max-width:560px;">

  <!-- HEADER -->
  <tr><td style="padding-bottom:24px;">
    <p style="margin:0;font-size:11px;font-weight:800;color:#6366f1;
      text-transform:uppercase;letter-spacing:2px;">DataAgent X</p>
    <h1 style="margin:6px 0 0;font-size:20px;font-weight:800;color:#fff;">
      ⚠️ Daily Churn Alert
    </h1>
    <p style="margin:4px 0 0;font-size:13px;color:#64748b;">{shop}</p>
  </td></tr>

  <!-- ALERT BANNER -->
  <tr><td style="background:rgba(239,68,68,0.08);border:1px solid
    rgba(239,68,68,0.2);border-radius:14px;padding:20px;margin-bottom:16px;">
    <p style="margin:0;font-size:15px;color:#fca5a5;font-weight:700;">
      {displayed_total} customer{'s' if displayed_total != 1 else ''}
      flagged at high churn risk today
    </p>
    <p style="margin:6px 0 0;font-size:13px;color:#94a3b8;">
      Overall churn risk: {churn_risk:.1f}% — act now to prevent revenue loss
    </p>
  </td></tr>
  <tr><td style="height:16px;"></td></tr>

  <!-- AT RISK TABLE -->
  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid
    rgba(255,255,255,0.06);border-radius:14px;padding:20px;">
    <p style="margin:0 0 14px;font-size:11px;color:#64748b;
      text-transform:uppercase;font-weight:800;letter-spacing:1px;">
      🚨 High Risk Customers
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      {rows_html}
    </table>
  </td></tr>
  <tr><td style="height:16px;"></td></tr>

  <!-- ACTIONS -->
  <tr><td style="background:rgba(99,102,241,0.08);border:1px solid
    rgba(99,102,241,0.2);border-radius:14px;padding:20px;">
    <p style="margin:0 0 10px;font-size:11px;color:#6366f1;
      text-transform:uppercase;font-weight:800;letter-spacing:1px;">
      💡 Recommended Actions
    </p>
    <p style="margin:0;font-size:13px;color:#cbd5e1;line-height:1.6;">
      • Send personalized win-back email with 20% discount<br>
      • Offer free shipping on next order<br>
      • Reach out via SMS for top-value at-risk customers
    </p>
  </td></tr>
  <tr><td style="height:24px;"></td></tr>

  <!-- CTA -->
  <tr><td align="center">
    <a href="{DASHBOARD_URL}" style="display:inline-block;background:#6366f1;
      color:#fff;text-decoration:none;padding:13px 28px;border-radius:10px;
      font-size:14px;font-weight:700;">
      View Full Report →
    </a>
  </td></tr>
  <tr><td style="height:20px;"></td></tr>

  <!-- FOOTER -->
  <tr><td style="text-align:center;border-top:1px solid #1e293b;padding-top:16px;">
    <p style="margin:0;font-size:11px;color:#475569;">
      DataAgent X · AI Commerce Intelligence · dataagentx.app
    </p>
    <p style="margin:4px 0 0;font-size:11px;color:#475569;">
      You're receiving this because you're on the Pro plan.
    </p>
  </td></tr>

</table>
</td></tr>
</table>
</body>
</html>"""

    return send_email(
        to_email=to_email,
        subject=f"⚠️ Churn Alert — {len(high_risk_customers)} customers at risk · {shop}",
        html_content=html,
    )
