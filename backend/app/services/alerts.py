# import pandas as pd
# import numpy as np

# def generate_alerts(df: pd.DataFrame, target: str, preds: list):
#     """Business logic to detect anomalies and generate alerts."""
#     alerts = []
#     try:
#         current_mean = df[target].tail(5).mean()
#         pred_mean = np.mean(preds) if len(preds) > 0 else 0
        
#         # If the AI predicts a 15% drop in revenue, fire an alert!
#         if pred_mean < current_mean * 0.85:
#             alerts.append({
#                 "type": "trend", 
#                 "severity": "high", 
#                 "message": f"Forecast indicates a potential 15%+ drop in {target.replace('_', ' ')}."
#             })
#     except Exception:
#         pass
        
#     return alerts

# def load_latest_data():
#     """Mock database call. Will be replaced by Supabase later."""
#     np.random.seed(42)
#     return pd.DataFrame({
#         "sales": np.random.randint(50, 200, 50),
#         "price": np.random.uniform(10, 20, 50),
#         "quantity": np.random.randint(1, 10, 50),
#         "shipping_cost": np.random.uniform(2, 8, 50),
#         "rating": np.random.uniform(3.0, 5.0, 50)
#     })



"""
app/services/alerts.py
Alert generation logic — called by analyzer.py during ML pipeline.
"""
from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger("dataagentx.alerts")


def generate_alerts(df: Any, target: str, predictions: list) -> list[dict[str, Any]]:
    """
    Generate business alerts from model predictions and data.
    Called during analysis pipeline.
    """
    alerts: list[dict[str, Any]] = []
    
    # Revenue drop alert
    if len(predictions) >= 2:
        recent = predictions[-1]
        previous = predictions[-2]
        if previous > 0:
            drop_pct = ((previous - recent) / previous) * 100
            if drop_pct > 15:
                alerts.append({
                    "type": "revenue_drop",
                    "severity": "high",
                    "message": f"Revenue dropped {drop_pct:.1f}% from previous period",
                })
    
    # Low prediction confidence
    if hasattr(df, "shape") and len(predictions) > 0:
        avg_pred = sum(predictions) / len(predictions)
        if avg_pred < 0:
            alerts.append({
                "type": "negative_forecast",
                "severity": "medium",
                "message": "Forecast indicates negative trend",
            })
    
    # Default: no critical alerts
    if not alerts:
        alerts.append({
            "type": "healthy",
            "severity": "low",
            "message": "No critical alerts detected",
        })
    
    return alerts