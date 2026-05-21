def format_alert_email(alerts, churn):

    lines = ["🚨 DataAgent X Alerts\n"]

    for a in alerts:
        lines.append(f"- {a['message']}")

    if churn:
        lines.append("\n⚠ High Churn Risk Customers:")
        for c in churn[:5]:
            lines.append(f"- {c['customer_id']} ({c['churn_risk']*100:.0f}%)")

    return "\n".join(lines)
