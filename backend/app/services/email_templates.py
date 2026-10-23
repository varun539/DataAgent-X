"""
app/services/email_templates.py
Email templates for DataAgent X alerts and notifications.
"""
from __future__ import annotations


def build_weekly_html(
    shop: str,
    generated_at: str,
    health_score: float,
    repeat_rate: float,
    high_risk_customers: int,
    revenue_forecast: float,
    top_driver: str,
    ai_summary: str,
    alerts: list,
    currency: str = "$",
    dashboard_url: str = "https://www.dataagentx.app",
) -> str:
    """Weekly digest email template."""

    alerts_html = ""
    for alert in alerts[:4]:
        severity = alert.get("severity", "low")
        color = (
            "#ef4444" if severity == "high"
            else "#f59e0b" if severity == "medium"
            else "#10b981"
        )
        alerts_html += f"""
        <div style="border-left:3px solid {color};padding:10px 12px;margin-bottom:10px;background:rgba(255,255,255,0.02);border-radius:0 8px 8px 0;">
            <p style="margin:0;font-size:13px;font-weight:700;color:#e2e8f0;">{alert.get('title', alert.get('message', ''))}</p>
        </div>"""

    if not alerts_html:
        alerts_html = '<p style="margin:0;font-size:13px;color:#64748b;">No alerts this week. Store is healthy ✅</p>'

    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#0a0a0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:40px 20px;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;">

  <tr><td style="padding-bottom:28px;">
    <p style="margin:0;font-size:11px;font-weight:800;color:#6366f1;text-transform:uppercase;letter-spacing:2px;">DataAgent X</p>
    <h1 style="margin:6px 0 0;font-size:20px;font-weight:800;color:#fff;">Weekly Store Intelligence</h1>
    <p style="margin:4px 0 0;font-size:13px;color:#64748b;">{shop} · {generated_at}</p>
  </td></tr>

  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:20px;margin-bottom:14px;">
    <p style="margin:0;font-size:14px;line-height:1.6;color:#cbd5e1;font-style:italic;">{ai_summary}</p>
  </td></tr>
  <tr><td style="height:14px;"></td></tr>

  <tr><td>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td width="31%" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:16px;text-align:center;">
        <p style="margin:0;font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700;">Revenue Forecast</p>
        <p style="margin:6px 0 0;font-size:20px;font-weight:800;color:#fff;">{currency}{revenue_forecast:,.0f}</p>
      </td>
      <td width="3%"></td>
      <td width="31%" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:16px;text-align:center;">
        <p style="margin:0;font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700;">Health Score</p>
        <p style="margin:6px 0 0;font-size:20px;font-weight:800;color:#10b981;">{health_score:.0f}%</p>
      </td>
      <td width="3%"></td>
      <td width="31%" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:16px;text-align:center;">
        <p style="margin:0;font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700;">At Risk</p>
        <p style="margin:6px 0 0;font-size:20px;font-weight:800;color:#ef4444;">{high_risk_customers}</p>
        <p style="margin:2px 0 0;font-size:9px;color:#475569;">top 5 in dashboard</p>
      </td>
    </tr>
    </table>
  </td></tr>
  <tr><td style="height:14px;"></td></tr>

  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:20px;">
    <p style="margin:0 0 12px;font-size:11px;color:#64748b;text-transform:uppercase;font-weight:800;letter-spacing:1px;">⚡ Top Growth Driver</p>
    <p style="margin:0;font-size:15px;font-weight:700;color:#6366f1;">{top_driver}</p>
  </td></tr>
  <tr><td style="height:14px;"></td></tr>

  <tr><td style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:14px;padding:20px;">
    <p style="margin:0 0 12px;font-size:11px;color:#64748b;text-transform:uppercase;font-weight:800;letter-spacing:1px;">🚨 Alerts</p>
    {alerts_html}
  </td></tr>
  <tr><td style="height:24px;"></td></tr>

  <tr><td align="center">
    <a href="{dashboard_url}" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;padding:13px 28px;border-radius:10px;font-size:14px;font-weight:700;">Open Dashboard →</a>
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


def format_alert_email(alerts: list, churn: list) -> str:
    """Plain text alert email for quick notifications."""
    lines = ["🚨 DataAgent X Alerts\n"]

    for a in alerts:
        msg = a.get("message") or a.get("title") or str(a)
        lines.append(f"• {msg}")

    if churn:
        lines.append("\n⚠️ High Churn Risk Customers:")
        for c in churn[:10]:
            cid   = c.get("customer_id") or c.get("id", "Unknown")
            risk  = c.get("churn_risk") or c.get("score", 0)
            lines.append(f"  - {cid} ({risk*100:.0f}% risk)")

    lines.append("\nView full report → https://www.dataagentx.app")
    return "\n".join(lines)
