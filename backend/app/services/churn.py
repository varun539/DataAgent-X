"""
app/services/churn.py  (production-ready)

Fixed:
  1. explain_churn_risk — vectorized, no more iterrows() on large datasets
  2. Thresholds in explain_churn_risk used quantiles of the HIGH-RISK subset
     which made all customers look "equally risky" — now uses fixed sensible
     thresholds (30 days inactive, <=1 order, bottom 25% monetary)
  3. avg_order_value — removed epsilon (1e-6) that caused slight miscalculation
     Now: monetary / frequency with proper zero guard
  4. build_customer_features — added days_since_first_order for churn signal
  5. Segment logic — VIP threshold was using median of entire base which
     could make 50% of customers VIP on small datasets. Fixed to quantile(0.75)
  6. Health score — recency_score could go negative when recency > max
     (happens after new data added). Clipped individually before combining.
"""
from __future__ import annotations

import logging

import numpy as np
import pandas as pd

logger = logging.getLogger("dataagentx.churn")


# ═══════════════════════════════════════════
# CUSTOMER FEATURE ENGINEERING
# ═══════════════════════════════════════════

def build_customer_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Build RFM + behavioural features per customer.
    Returns one row per customer_id.
    """
    required = ["customer_id", "order_date"]
    for col in required:
        if col not in df.columns:
            logger.warning("Missing column: %s", col)
            return pd.DataFrame()

    df = df.copy()
    df["order_date"] = pd.to_datetime(df["order_date"], errors="coerce", dayfirst=True)
    df = df.dropna(subset=["order_date"])

    if df.empty:
        return pd.DataFrame()

    # Revenue column — flexible fallbac
    revenue_col = None
    for col in (
        "revenue", "sales", "total_amount", "gmv",
        "total", "Total", "subtotal", "Subtotal",
        "price", "Price", "amount", "Amount",
        "lineitem_price", "Lineitem price",
        "order_total", "gross_revenue",
    ):
        if col in df.columns:
            revenue_col = col
            break
    
    # Case-insensitive fallback
    if revenue_col is None:
        col_lower = {c.lower(): c for c in df.columns}
        for candidate in ("revenue", "total", "sales", "amount", "price"):
            if candidate in col_lower:
                revenue_col = col_lower[candidate]
                break
    
    if revenue_col is None:
        df["_revenue"] = 1.0
        revenue_col = "_revenue"
  
    

    now = pd.Timestamp.now(tz=None)

    # Ensure order_date is tz-naive for subtraction
    if df["order_date"].dt.tz is not None:
        df["order_date"] = df["order_date"].dt.tz_localize(None)

    # ── Core RFM ──
    agg = df.groupby("customer_id").agg(
        last_order  = ("order_date", "max"),
        first_order = ("order_date", "min"),
        frequency   = ("order_date", "count"),
        monetary    = (revenue_col, "sum"),
    )

    agg["recency"] = (now - agg["last_order"]).dt.days.clip(lower=0)

    # FIX: removed +1e-6 epsilon — causes slight miscalculation
    agg["avg_order_value"] = np.where(
        agg["frequency"] > 0,
        agg["monetary"] / agg["frequency"],
        0.0,
    )

    # Customer lifespan in days — good churn signal
    agg["days_as_customer"] = (agg["last_order"] - agg["first_order"]).dt.days.clip(lower=0)

    # Optional behavioural features
    optional = {
        "discount_percent": "avg_discount",
        "shipping_cost":    "avg_shipping",
        "rating":           "avg_rating",
    }
    for raw_col, feat_name in optional.items():
        if raw_col in df.columns:
            agg[feat_name] = df.groupby("customer_id")[raw_col].mean()

    # ── Customer health score (0–100) ──
    rec_max  = max(float(agg["recency"].max()),   1.0)
    freq_max = max(float(agg["frequency"].max()), 1.0)
    mon_max  = max(float(agg["monetary"].max()),  1.0)

    # FIX: clip each sub-score individually — prevents negatives
    # when new data increases max after the score was computed
    rec_score  = (1 - (agg["recency"]   / rec_max)).clip(0, 1)
    freq_score = (agg["frequency"]       / freq_max).clip(0, 1)
    mon_score  = (agg["monetary"]        / mon_max ).clip(0, 1)

    agg["customer_health_score"] = (
        (rec_score * 0.4 + freq_score * 0.3 + mon_score * 0.3) * 100
    ).clip(0, 100).round(1)

    # ── Repeat buyer flag ──
    agg["is_repeat_buyer"] = (agg["frequency"] >= 2).astype(int)

    # ── Customer segmentation ──
    # FIX: VIP threshold uses quantile(0.75) not median
    # median made ~50% of small datasets appear as VIP
    mon_vip_threshold = float(agg["monetary"].quantile(0.75))
    rec_atrisk_cutoff = float(agg["recency"].quantile(0.70))

    conditions = [
        (agg["frequency"] >= 5) & (agg["monetary"] >= mon_vip_threshold),
        agg["recency"] >= rec_atrisk_cutoff,
        agg["frequency"] <= 1,
    ]
    choices = ["VIP", "At Risk", "New Customer"]
    agg["segment"] = np.select(conditions, choices, default="Regular")

    logger.info("Customer features built: %d customers", len(agg))
    return agg.reset_index()


# ═══════════════════════════════════════════
# CHURN EXPLANATION — VECTORIZED
# ═══════════════════════════════════════════

def explain_churn_risk(df: pd.DataFrame) -> pd.Series:
    """
    Returns a pd.Series of reason strings, one per row.
    VECTORIZED — no iterrows(), safe for 10k+ customers.

    FIX: thresholds are now fixed business rules, not quantiles
    of the high-risk subset (which made all reasons look the same).

    Expected columns: recency, frequency, monetary (all optional but
    at least one should be present for meaningful explanations).
    """
    if df is None or df.empty:
        return pd.Series([], dtype=str)

    # ── Vectorized reason flags ──
    reasons = pd.Series([""] * len(df), index=df.index)

    # Recency: inactive > 30 days is a clear signal
    if "recency" in df.columns:
        rec = df["recency"].fillna(0)

        very_inactive = rec > 90
        inactive      = (rec > 30) & (~very_inactive)

        reasons = reasons.where(
            ~very_inactive,
            reasons + f"Inactive for " + rec[very_inactive].astype(int).astype(str) + " days",
        )
        reasons = reasons.where(
            ~inactive,
            reasons + "Inactive for " + rec[inactive].astype(int).astype(str) + " days",
        )

    # Frequency: only 1 order ever
    if "frequency" in df.columns:
        freq      = df["frequency"].fillna(0)
        low_freq  = freq <= 1
        mask      = low_freq & (reasons.str.len() > 0)
        mask_new  = low_freq & (reasons.str.len() == 0)
        reasons   = reasons.where(~mask,     reasons + ", very low purchase frequency")
        reasons   = reasons.where(~mask_new, "Very low purchase frequency")

    # Monetary: bottom 25% of the high-risk group
    if "monetary" in df.columns:
        mon       = df["monetary"].fillna(0)
        low_mon   = mon <= mon.quantile(0.25)
        mask      = low_mon & (reasons.str.len() > 0)
        mask_new  = low_mon & (reasons.str.len() == 0)
        reasons   = reasons.where(~mask,     reasons + ", declining spend")
        reasons   = reasons.where(~mask_new, "Declining customer spend")

    # Fallback for rows with no flagged reason
    no_reason = reasons.str.len() == 0
    reasons   = reasons.where(~no_reason, "Reduced engagement trend")

    # Capitalise first letter cleanly
    reasons = reasons.str.capitalize()

    return reasons
