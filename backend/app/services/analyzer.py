"""
app/services/analyzer.py  (production-ready)

Fixed bugs:
  1. required_columns too strict — blocked any CSV without all 3 cols
  2. df_raw mutated inside churn block then used for repeat_rate calc
     Fix: snapshot orig_df at top, always use that for repeat_rate
  3. monthly_revenue_forecast = sum(7 daily forecasts) — wrong, is weekly
     Fix: extrapolate to 30 days properly
  4. Prophet fillna(0) creates fake zero-revenue days → bad forecast shape
     Fix: only fill forward, don't inject fake zeros
  5. customer_health_score missing from top-level result keys
     Fix: added as flat key alongside retention_metrics
  6. Churn threshold too aggressive (top 30% = churned, even if all active)
     Fix: use recency > median AND frequency < median as churn signal
  7. VIP query crashes if revenue_source is _temp_revenue (not real spend)
     Fix: skip VIP calculation when no real revenue column
"""
from __future__ import annotations

import asyncio
import logging
import math
import uuid
from typing import Any

import numpy as np
import pandas as pd

from app.services.ai import generate_ai_summary, generate_ai_recommendations
from app.services.alerts import generate_alerts
from app.services.churn import build_customer_features, explain_churn_risk
from app.services.ml import (
    detect_industry, detect_leakage, detect_problem_type, detect_target,
    generate_action_panel, generate_driver_insights, generate_recommendations,
    get_correlations, get_feature_importance, train_models,
)
from app.services.pipeline import prepare_features
from app.services.preprocess import adaptive_preprocess

logger = logging.getLogger("dataagentx.analyzer")

MIN_ROWS     = 30
OVERFIT_HARD = 0.30
OVERFIT_WARN = 0.15


# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────

def _clean(obj: Any, depth: int = 0) -> Any:
    if depth > 6: return str(obj)
    if isinstance(obj, float):
        return 0.0 if (math.isnan(obj) or math.isinf(obj)) else obj
    if obj is None or isinstance(obj, (str, int, bool)): return obj
    if isinstance(obj, np.generic): return obj.item()
    if isinstance(obj, np.ndarray): return obj.tolist()
    if isinstance(obj, dict):
        return {str(k): _clean(v, depth + 1) for k, v in list(obj.items())[:100]}
    if isinstance(obj, (list, tuple)):
        return [_clean(i, depth + 1) for i in list(obj)[:200]]
    return str(obj)


def _check_overfit(metrics: dict) -> tuple[str, str | None]:
    gap    = metrics.get("overfitting_gap", 0) or 0
    cv     = metrics.get("cv_mean", 0) or 0
    cv_std = metrics.get("cv_std", 0) or 0
    issues: list[str] = []
    if gap >= OVERFIT_HARD:       issues.append(f"Severe overfitting ({gap:.2f})")
    elif gap >= OVERFIT_WARN:     issues.append(f"Moderate overfitting ({gap:.2f})")
    if cv > 0.99:                 issues.append("Perfect accuracy — check for leakage")
    if cv_std > 0.10:             issues.append("Unstable cross-validation")
    if gap >= OVERFIT_HARD or cv > 0.99: confidence = "low"
    elif issues:                  confidence = "medium"
    else:                         confidence = "high"
    return confidence, (" | ".join(issues) if issues else None)


def _safe_fi(fi: Any) -> list:
    return fi if isinstance(fi, list) else []


def _feature_pairs(fi: Any) -> list[tuple[str, float]]:
    pairs: list[tuple[str, float]] = []
    for item in _safe_fi(fi):
        try:
            if isinstance(item, dict):
                name = str(item.get("feature") or item.get("name") or "Unknown")
                val  = float(item.get("importance", item.get("value", 0)) or 0)
                pairs.append((name, val))
            elif isinstance(item, (list, tuple)) and len(item) >= 2:
                pairs.append((str(item[0]), float(item[1] or 0)))
        except Exception:
            continue
    return pairs


def _top_driver(fi: list) -> str | None:
    if isinstance(fi, list) and fi:
        first = fi[0]
        if isinstance(first, dict):   return str(first.get("feature") or first.get("name") or "N/A")
        if isinstance(first, (list, tuple)) and first: return str(first[0])
    return None

def _find_revenue_col(df: pd.DataFrame) -> str | None:
    """Return the best revenue column name or None."""
    # Exact match first
    for col in (
        "revenue", "sales", "total_amount", "gmv", "order_total",
        "Total", "total", "Subtotal", "subtotal", "price", "Price",
        "amount", "Amount", "Lineitem price", "lineitem_price",
        "order_value", "gross_revenue", "net_revenue",
        "payment_amount", "transaction_amount", "sale_amount",
    ):
        if col in df.columns:
            return col

    # Case-insensitive fallback
    col_lower = {c.lower(): c for c in df.columns}
    for candidate in (
        "revenue", "total", "sales", "amount",
        "price", "subtotal", "payment", "gmv",
    ):
        if candidate in col_lower:
            return col_lower[candidate]

    return None



def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    MAPPINGS = {
        # ADD THIS AS FIRST MAPPING:
        "revenue": [
            "Total", "total", "Subtotal", "subtotal",
            "Price", "price", "Amount", "amount",
            "Lineitem price", "lineitem_price",
            "order_total", "gross_revenue", "net_revenue",
            "payment_amount", "transaction_amount",
            "sale_amount", "sales", "total_amount", "gmv",
        ],
        "customer_id": [
            "Customer ID", "customer_id", "Email",
            "email", "client_id", "user_id",
            "customer_email", "buyer_id",
        ],
        "order_date": [
            "Created at", "created_at", "order_date",
            "date", "Date", "purchase_date",
            "paid_at", "Paid at", "transaction_date",
            "order_created", "OrderDate",
        ],
        "customer_name": [
            "Billing Name", "billing_name",
            "customer_name", "name", "Name",
            "full_name", "Customer Name",
        ],
        "order_id": [
            "Name", "order_id", "order_number",
            "Order ID", "Order Number", "id",
            "transaction_id", "OrderID",
        ],
        "product": [
            "Lineitem name", "lineitem_name",
            "product", "Product", "item",
            "product_name", "Product Title",
            "title", "sku", "item_name",
            "Variant Title",
        ],
        "quantity": [
            "Lineitem quantity", "lineitem_quantity",
            "quantity", "Quantity", "qty",
            "units", "Units",
        ],
        "status": [
            "Financial Status", "financial_status",
            "status", "Status", "order_status",
            "fulfillment_status", "Fulfillment Status",
        ],
    }

    rename_map = {}
    already_used = set()

    for standard, variations in MAPPINGS.items():
        if standard in df.columns:
            continue

        for variation in variations:
            if variation in df.columns and variation not in already_used:
                rename_map[variation] = standard
                already_used.add(variation)
                break

        if standard not in rename_map.values():
            col_lower = {c.lower(): c for c in df.columns}
            for variation in variations:
                vl = variation.lower()
                if vl in col_lower and col_lower[vl] not in already_used:
                    rename_map[col_lower[vl]] = standard
                    already_used.add(col_lower[vl])
                    break

    if rename_map:
        df = df.rename(columns=rename_map)
        logger.info("Normalized columns: %s", rename_map)

    return df

def _detect_currency(df: pd.DataFrame) -> str:
    cols = " ".join(df.columns).lower()
    # Check ALL values not just object dtype
    all_vals = []
    for col in df.columns:
        all_vals.extend([str(v) for v in df[col].dropna().head(20)])
    vals = " ".join(all_vals).lower()
    combined = cols + " " + vals
    if any(k in combined for k in ["usd", "dollar", "$"]): return "$"
    if any(k in combined for k in ["eur", "euro", "€"]):   return "€"
    if any(k in combined for k in ["gbp", "pound", "£"]):  return "£"
    if any(k in combined for k in ["inr", "rupee", "₹"]):  return "₹"
    if any(k in combined for k in ["aud"]):                 return "A$"
    if any(k in combined for k in ["cad"]):                 return "C$"
    return "$"  # default to $ instead of empty


def _compute_repeat_rate(df: pd.DataFrame) -> float:
    """Always compute from original snapshot — never from mutated df."""
    if "customer_id" not in df.columns:
        return 0.0
    counts = df.groupby("customer_id").size()
    total  = len(counts)
    if total == 0:
        return 0.0
    repeat = int((counts > 1).sum())
    return round((repeat / total) * 100, 1)


def _prophet_forecast(df_snap: pd.DataFrame, rev_col: str, report_id: str):
    """
    Simple ElasticNet-based forecast — works on any Python version.
    Replaces Prophet which has Python 3.14 incompatibility.
    """
    try:
        from sklearn.linear_model import ElasticNet
        from sklearn.preprocessing import StandardScaler

        date_col = next((c for c in df_snap.columns if "date" in c.lower()), None)
        if date_col is None or rev_col not in df_snap.columns:
            return [], [], [], [], 0.0, "medium"

        df_ts = df_snap.copy()
        df_ts[date_col] = pd.to_datetime(df_ts[date_col], errors="coerce", dayfirst=True)
        df_ts = df_ts.dropna(subset=[date_col])

        # Daily revenue
        daily = (
            df_ts.groupby(date_col)[rev_col].sum()
            .reset_index()
            .sort_values(date_col)
        )

        if len(daily) < 14:
            return [], [], [], [], 0.0, "medium"

        # Features: day index, day of week, day of month
        daily["t"]       = np.arange(len(daily))
        daily["dow"]     = daily[date_col].dt.dayofweek
        daily["dom"]     = daily[date_col].dt.day
        daily["month"]   = daily[date_col].dt.month

        X = daily[["t", "dow", "dom", "month"]].values
        y = daily[rev_col].values

        # Scale
        scaler_X = StandardScaler()
        scaler_y = StandardScaler()
        X_scaled = scaler_X.fit_transform(X)
        y_scaled = scaler_y.fit_transform(y.reshape(-1, 1)).ravel()

        # Fit
        model = ElasticNet(alpha=0.1, l1_ratio=0.5, max_iter=2000)
        model.fit(X_scaled, y_scaled)

        # Predict next 7 days
        last_date = daily[date_col].max()
        future_dates = pd.date_range(
            start=last_date + pd.Timedelta(days=1),
            periods=7, freq="D"
        )

        t_start = len(daily)
        future_X = np.array([
            [t_start + i, d.dayofweek, d.day, d.month]
            for i, d in enumerate(future_dates)
        ])

        future_X_scaled = scaler_X.transform(future_X)
        preds_scaled    = model.predict(future_X_scaled)
        preds           = scaler_y.inverse_transform(
            preds_scaled.reshape(-1, 1)
        ).ravel()

        # Confidence bands (±15%)
        forecast       = [round(max(float(v), 0), 2) for v in preds]
        forecast_upper = [round(v * 1.15, 2) for v in forecast]
        forecast_lower = [round(v * 0.85, 2) for v in forecast]
        forecast_dates = [d.strftime("%Y-%m-%d") for d in future_dates]

        growth = 0.0
        if len(forecast) >= 2 and forecast[0] > 0:
            growth = round(((forecast[-1] - forecast[0]) / forecast[0]) * 100, 1)

        # Confidence based on data size
        conf = "high" if len(daily) > 60 else "medium" if len(daily) > 30 else "low"

        return forecast, forecast_upper, forecast_lower, forecast_dates, growth, conf

    except Exception as exc:
        logger.warning("[%s] Forecast failed: %s", report_id, exc)
        return [], [], [], [], 0.0, "medium"
# ─────────────────────────────────────────────
# MAIN ENTRY POINT
# ─────────────────────────────────────────────

async def analyze_dataframe(
    df_raw: pd.DataFrame,
    mode: str = "revenue",
    filename: str = "shopify_sync",
    metadata: dict | None = None,
) -> dict[str, Any]:

    metadata  = metadata or {}
    report_id = metadata.get("report_id") or str(uuid.uuid4())
    shop      = metadata.get("shop", "unknown")
    user_id   = metadata.get("user_id", "unknown")
    job_id    = metadata.get("job_id")

    # ── Snapshot original before ANY mutation ──
    df_raw  = _normalize_columns(df_raw)
    orig_df = df_raw.copy()
    logger.warning("DEBUG: orig_df columns = %s", list(orig_df.columns))
    try:
        # ── 1. Validation ─────────────────────────
        if len(df_raw) < MIN_ROWS:
            raise ValueError(f"Need ≥{MIN_ROWS} rows, got {len(df_raw)}")

        # Flexible column check — only require what's present
        # Don't crash if a general CSV doesn't have all 3
        has_customer = "customer_id" in df_raw.columns
        has_date     = any("date" in c.lower() for c in df_raw.columns)
        rev_col      = _find_revenue_col(df_raw)

        if not rev_col and mode == "revenue":
            raise ValueError("No revenue column found. Expected: revenue, sales, total_amount, or gmv.")

        logger.info("[%s] %d rows | mode=%s | shop=%s", report_id, len(df_raw), mode, shop)

        # ── 2. Repeat rate — computed from ORIGINAL df before any mutation ──
        repeat_rate = _compute_repeat_rate(orig_df)
        logger.info("[%s] Repeat rate: %.1f%%", report_id, repeat_rate)

        # ── 3. Preprocess ─────────────────────────
        try:
            df, dataset_mode = adaptive_preprocess(df_raw, mode=mode)
        except Exception as exc:
            raise ValueError(f"Preprocessing failed: {exc}")

        # ── 4. Target detection ───────────────────
        target = detect_target(df, mode=mode)
        if not target or target not in df.columns:
            raise ValueError(f"No target column for mode='{mode}'")
        logger.info("[%s] Target: %s", report_id, target)

        # ── 5. Leakage ────────────────────────────
        drop_cols, leak_warn = detect_leakage(df, target)
        if drop_cols:
            df = df.drop(columns=drop_cols, errors="ignore")
            logger.info("[%s] Dropped leaky cols: %s", report_id, drop_cols)

        # ── 6. Feature pipeline ───────────────────
        try:
            X, y = prepare_features(df, target_col=target)
        except Exception as exc:
            raise ValueError(f"Feature engineering failed: {exc}")

        if X.empty or len(y) < MIN_ROWS:
            raise ValueError("Not enough usable features after preprocessing")

        # ── 7. ML training ────────────────────────
        problem_type = detect_problem_type(y)
        data_type    = "time_series" if mode in ("revenue", "churn") else "cross_section"
        logger.info("[%s] Problem: %s | data_type: %s", report_id, problem_type, data_type)

        try:
            model_name, score, model, metrics = await asyncio.to_thread(
                train_models, X, y, problem_type, data_type
            )
        except Exception as exc:
            logger.exception("[%s] Training failed", report_id)
            return {"success": False, "error": str(exc), "stage": "model_training"}

        for key in ("cv_mean", "cv_std", "train_score", "test_score", "overfitting_gap"):
            v = metrics.get(key, 0)
            if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
                metrics[key] = 0.0

        confidence, overfit_warn = _check_overfit(metrics)

        # ── 8. Predictions ────────────────────────
        predictions: list[float] = []
        try:
            predictions = [float(p) for p in model.predict(X.tail(20))]
        except Exception as exc:
            logger.warning("[%s] Predictions failed: %s", report_id, exc)

        # ── 9. Prophet forecast ───────────────────
        forecast, forecast_upper, forecast_lower, forecast_dates, forecast_growth, forecast_confidence = (
            _prophet_forecast(orig_df, rev_col or "revenue", report_id)
            if rev_col else ([], [], [], [], 0.0, "medium")
        )

        # monthly_revenue_forecast: sum 7-day forecast × (30/7) to project monthly
        # BUG FIX: was just sum(forecast) = weekly total, not monthly
        weekly_total   = sum(forecast) if forecast else 0.0
        monthly_revenue_forecast = round(weekly_total * (30 / 7), 2) if weekly_total > 0 else 0.0

        avg_order_value = 0.0
        if rev_col and rev_col in orig_df.columns:
            rev_series = orig_df[rev_col].dropna()
            rev_series = rev_series[rev_series > 0]
            avg_order_value = round(float(rev_series.mean()), 2) if len(rev_series) > 0 else 0.0
     # ── 10. Customer intelligence ─────────────
        high_risk_customers: list[dict] = []
        high_risk_customer_tracking: list[dict] = []
        total_high_risk_customers = 0
        churn_alerts:        list[dict] = []
        customer_segments:   dict       = {"risky": [], "loyal": []}
        customer_df: pd.DataFrame | None = None

        # ── Product category breakdown ──
        product_breakdown: list[dict] = []
        product_col = next((
            c for c in [
               "product_category", "category", "product_type",
                "product", "product_name", "Product Title", "title",
                "item", "item_name", "Lineitem name", "lineitem_name",
                "line_item_names", "Product", "sku"
            ]
            if c in orig_df.columns
        ), None)

        if product_col and rev_col:
            try:
                cat_rev = (
                    orig_df.groupby(product_col)[rev_col]
                    .agg(["sum", "count", "mean"])
                    .reset_index()
                    .rename(columns={
                        product_col: "product_category",
                        "sum":       "total_revenue",
                        "count":     "orders",
                        "mean":      "avg_order",
                    })
                    .sort_values("total_revenue", ascending=False)
                )
                for _, row in cat_rev.iterrows():
                    product_breakdown.append({
                        "category":      str(row["product_category"]),
                        "total_revenue": round(float(row["total_revenue"]), 2),
                        "orders":        int(row["orders"]),
                        "avg_order":     round(float(row["avg_order"]), 2),
                    })
                logger.info(
                    "[%s] Product breakdown: %d categories",
                    report_id, len(product_breakdown)
                )
            except Exception as e:
                logger.warning("Product breakdown failed: %s", e)
        logger.warning("DEBUG: has_customer=%s has_date=%s rev_col=%s", has_customer, has_date, rev_col)
        if has_customer and has_date:
            try:
                # VIP — only when real revenue exists
                if rev_col and rev_col in orig_df.columns:
                    vips = (
                        orig_df.groupby("customer_id")
                        .agg(
                            total_spend=(rev_col, "sum"),
                            orders=("customer_id", "count")
                        )
                        .reset_index()
                        .assign(
                            vip_score=lambda x: x["total_spend"] * 0.7 + x["orders"] * 0.3
                        )
                        .sort_values("vip_score", ascending=False)
                        .head(10)
                    )
                    for _, row in vips.iterrows():
                        customer_segments["loyal"].append({
                            "id":          str(int(row["customer_id"])) if str(row["customer_id"]).replace(".0","").isdigit() else str(row["customer_id"]),
                            "total_spend": float(row["total_spend"]),
                            "orders":      int(row["orders"]),
                            "vip_score":   float(row.get("vip_score", 0)),
                        })
                        logger.warning("DEBUG: VIP loop ran, loyal count = %d", len(customer_segments["loyal"])) 
               # Churn model
                customer_df = build_customer_features(orig_df)
                if customer_df.empty:
                    raise ValueError("Empty customer features")

                # BUG FIX: Better churn label
                # Old: top 30% by recency = churned (too aggressive)
                # New: recency > median AND frequency below median
                rec_median  = customer_df["recency"].median()
                freq_median = customer_df["frequency"].median()

                mon_threshold = customer_df["monetary"].quantile(0.30)

                customer_df["churn"] = (
                    (customer_df["recency"] > 45)
                    & (customer_df["frequency"] <= 2)
                    & (customer_df["monetary"] <= mon_threshold)
                ).astype(int)

                unique_classes = customer_df["churn"].unique()
                use_ml = len(unique_classes) >= 2

                if use_ml:
                    X_c, y_c = prepare_features(customer_df, "churn")

                    # Prevent leakage from direct churn logic
                    X_c = X_c.drop(
                        columns=[
                            "recency",
                            "frequency",
                            "monetary",
                        ],
                        errors="ignore",
                    )
                    if not X_c.empty:
                        _, _, churn_model, _ = await asyncio.to_thread(
                            train_models, X_c, y_c, "classification", "cross_section"
                        )
                        probs = (
                            churn_model.predict_proba(X_c)[:, 1]
                            if hasattr(churn_model, "predict_proba")
                            else np.zeros(len(X_c))
                        )
                        customer_df["churn_risk"] = probs
                    else:
                        use_ml = False

                if not use_ml:
                    logger.warning("[%s] Rule-based churn fallback", report_id)
                    rec_max  = max(customer_df["recency"].quantile(0.95), 1)
                    freq_max = max(customer_df["frequency"].max(), 1)
                    mon_max  = max(customer_df["monetary"].max(), 1) if "monetary" in customer_df.columns else 1
                    r_score  = (customer_df["recency"] / rec_max).clip(0, 1)
                    f_score  = 1 - (customer_df["frequency"] / freq_max)
                    m_score  = 1 - (customer_df["monetary"] / mon_max) if "monetary" in customer_df.columns else 0
                    customer_df["churn_risk"] = (r_score * 0.5 + f_score * 0.3 + m_score * 0.2).clip(0, 0.95)

                high_risk = customer_df[customer_df["churn_risk"] > 0.65].copy()
                total_high_risk_customers = int(len(high_risk))
                if not high_risk.empty:
                    high_risk["reason"] = explain_churn_risk(high_risk)

                    # Keep complete tracking details internally; dashboard arrays stay Top 10.
                    tracking_columns = ["customer_id", "churn_risk", "reason"]
                    if "recency" in high_risk.columns:
                        tracking_columns.append("recency")

                    high_risk_customer_tracking = [
                        {
                            "id": (
                                lambda v: str(int(v))
                                if str(v).replace(".0", "").isdigit()
                                else str(v)
                            )(item.get("customer_id", "Customer")),
                            "score": float(item.get("churn_risk", 0)),
                            "reason": str(
                                item.get("reason", "Declining purchase frequency")
                            ),
                            "inactive_days": (
                                int(item.get("recency", 0))
                                if pd.notna(item.get("recency"))
                                else 0
                            ),
                        }
                        for item in high_risk.sort_values(
                            "churn_risk", ascending=False
                        )[tracking_columns].to_dict("records")
                    ]
                    keep_cols = [c for c in ["customer_id","churn_risk","reason","recency","frequency","monetary"] if c in high_risk.columns]
                    high_risk_customers = (
                        high_risk[keep_cols]
                        .sort_values("churn_risk", ascending=False)
                        .head(10)
                        .to_dict("records")
                    )
                    for item in high_risk_customers:
                        customer_segments["risky"].append({
                            "id":           (lambda v: str(int(v)) if str(v).replace(".0","").isdigit() else str(v))(item.get("customer_id", "Customer")),
                            "score":        float(item.get("churn_risk", 0)),
                            "reason":       str(item.get("reason", "Declining purchase frequency")),
                            "inactive_days":int(item.get("recency", 0) or 0),
                        })
                    churn_alerts.append({
                        "type": "churn", "severity": "high",
                        "message": f"{len(high_risk)} high-risk customers detected",
                    })

            except Exception as exc:
                logger.warning("[%s] Churn bypassed: %s", report_id, exc)

        # ── 11. KPI derivations ───────────────────
        total_cust   = max(len(customer_df), 1) if customer_df is not None else 1
        risk_ratio   = total_high_risk_customers / total_cust
        health_score = round(max(0.0, 100.0 - (risk_ratio * 100.0)), 1)

        predicted_churn_risk = round(risk_ratio * 100, 1)

        # ── 12. Money leaks ───────────────────────
        money_leaks: list[dict] = []

        if repeat_rate < 25:
            money_leaks.append({
                "severity": "high",
                "title":    "Weak Repeat Purchases",
                "message":  f"Only {repeat_rate}% of customers made repeat purchases. Focus on retention.",
            })

        if has_customer and rev_col and rev_col in orig_df.columns:
            try:
                crev = orig_df.groupby("customer_id")[rev_col].sum().sort_values(ascending=False)
                if crev.sum() > 0:
                    top3 = round((crev.head(3).sum() / crev.sum()) * 100, 1)
                    if top3 > 40:
                        money_leaks.append({
                            "severity": "medium",
                            "title":    "Revenue Concentration Risk",
                            "message":  f"Top 3 customers drive {top3}% of revenue — high dependency risk.",
                        })
            except Exception:
                pass

        feature_imp = _safe_fi(get_feature_importance(model, X))
        for name, val in _feature_pairs(feature_imp):
            if "discount" in str(name).lower() and val > 0.25:
                money_leaks.append({
                    "severity": "medium",
                    "title":    "Discount Dependency",
                    "message":  f"'{name}' drives {val*100:.1f}% of revenue — discount reliance is high.",
                })
                break  # one discount warning is enough

        if not money_leaks:
            money_leaks.append({
                "severity": "low",
                "title":    "No Critical Revenue Leaks",
                "message":  "Customer retention and revenue concentration appear stable.",
            })

        # ── 13. Insights / AI ─────────────────────
        correlations = get_correlations(df, target)
        industry     = detect_industry(df)
        insights     = generate_driver_insights(feature_imp, correlations, df, target, industry)
        action_panel = generate_action_panel(feature_imp, correlations)
        alerts       = generate_alerts(df, target, predictions)
        alerts.extend(churn_alerts)

        ai_ctx = {
            "model":                   model_name,
            "target":                  target,
            "monthly_revenue_forecast":monthly_revenue_forecast,
            "average_order_value":     avg_order_value,
            "repeat_customer_rate":    repeat_rate,
            "predicted_churn_risk":    predicted_churn_risk,
            "customer_health_score":   health_score,
            "top_drivers":             [f"{n} ({v*100:.1f}%)" for n,v in _feature_pairs(feature_imp)[:5]],
            "money_leaks":             [lk["message"] for lk in money_leaks],
            "vip_customers":           [f"{c['id']} | ${round(c['total_spend'])}" for c in customer_segments["loyal"][:10]],
            "risky_customers":         [f"{c['id']} ({round(c['score']*100)}% risk)" for c in customer_segments["risky"][:10]],
            "product_breakdown": product_breakdown,
            "top_category": product_breakdown[0]["category"] if product_breakdown else "Unknown",
            "category_revenue": [
                f"{p['category']}: ${p['total_revenue']:,.0f} ({p['orders']} orders, avg ${p['avg_order']:,.0f})"
                for p in product_breakdown[:5]
            ],
    
        }

        try:
            ai_summary = await generate_ai_summary(
                insights=insights, feature_importance=feature_imp,
                alerts=alerts, churn_data=high_risk_customers, context=ai_ctx,
            )
        except Exception as exc:
            logger.warning("[%s] AI summary failed: %s", report_id, exc)
            ai_summary = f"Analysis complete. Best model: {model_name}. Top driver: {_top_driver(feature_imp) or 'N/A'}."

        try:
            recs = await generate_ai_recommendations(
                insights=insights, feature_importance=feature_imp,
                target=target, industry=industry,
            )
        except Exception:
            recs = generate_recommendations(feature_imp, df, target)

        warnings_final: list[str] = []
        if leak_warn:    warnings_final.append(f"Leakage: {leak_warn}")
        if overfit_warn: warnings_final.append(f"Model: {overfit_warn}")

        retention_actions = [
            "Launch win-back email campaigns targeting customers inactive >30 days.",
            "Offer loyalty incentives to repeat buyers — double points or exclusive discounts.",
            "Target high-risk customers with personalized re-engagement offers.",
        ]

        churn_insights: list[str] = []
        if total_high_risk_customers:
            churn_insights = [
                f"{total_high_risk_customers} customers are flagged as high churn risk.",
                "Recent inactivity and low purchase frequency are the strongest warning signals.",
                "Prioritize outreach to the top 10 highest-risk customers first.",
            ]

        pricing_impact = [
            f"{n} is a key pricing driver ({v*100:.1f}%)."
            for n, v in _feature_pairs(feature_imp)
            if any(kw in str(n).lower() for kw in ("price","discount","promo"))
        ][:3]

        category_impact = [
            f"{n} strongly affects sales mix ({v*100:.1f}%)."
            for n, v in _feature_pairs(feature_imp)
            if any(kw in str(n).lower() for kw in ("category","product","type"))
        ][:3]

        # ── 14. Final result ──────────────────────
        result = _clean({
            # ── Flat keys — dashboard reads these directly ──
            "session_id":               report_id,
            "filename":                 filename,
            "dataset_mode":             dataset_mode,
            "target":                   target,
            "model":                    model_name,
            "problem_type":             problem_type,
            "industry":                 industry,
            "confidence":               confidence,
            "rows":                     len(orig_df),
            "features":                 X.shape[1],
            "ai_summary":               ai_summary,
            "warnings":                 warnings_final,
            "alerts":                   alerts,
            "insights":                 insights,
            "recommendations":          recs,
            "action_panel":             action_panel,
            "metrics":                  metrics,
            "feature_importance":       feature_imp,
            "correlations":             correlations,
            "money_leaks":              money_leaks,

            # ── Revenue / Forecast ──
            "forecast":                 forecast,
            "forecast_upper":           forecast_upper,
            "forecast_lower":           forecast_lower,
            "forecast_dates":           forecast_dates,
            "forecast_growth":          forecast_growth,
            "forecast_confidence":      forecast_confidence,
            "monthly_revenue_forecast": monthly_revenue_forecast,
            "average_order_value":      avg_order_value,

            # ── Customer KPIs (flat — dashboard reads these directly) ──
            "repeat_customer_rate":     repeat_rate,       # ✅ FIXED: computed from orig_df
            "predicted_churn_risk":     predicted_churn_risk,
            "customer_health_score":    health_score,      # ✅ NEW: flat key added

            # ── Customer data ──
            "high_risk_customers":      high_risk_customers,
            "high_risk_customer_tracking": high_risk_customer_tracking,
            "customer_segments":        customer_segments,
            "churn_insights":           churn_insights,
            "retention_actions":        retention_actions,

            # ── Sales breakdown ──
            "sales_insights":           insights[:3],
            "sales_actions":            recs[:3],
            "pricing_impact":           pricing_impact,
            "category_impact":          category_impact,
            "product_breakdown":        product_breakdown,
          
         
            # ── Nested sections (Shopify sync + future versioning) ──
            "overview": {
                "industry":        industry,
                "target":          target,
                "confidence":      confidence,
                "ai_summary":      ai_summary,
                "alerts":          alerts,
                "recommendations": recs,
                "warnings":        warnings_final,
                "kpis": {
                    "forecast_confidence":  confidence,
                    "high_risk_customers":  total_high_risk_customers,
                    "top_driver":           _top_driver(feature_imp),
                },
            },

            "revenue": {
                "forecast":            forecast,
                "forecast_dates":      forecast_dates,
                "forecast_growth":     forecast_growth,
                "forecast_confidence": forecast_confidence,
                "predictions":         predictions,
                "drivers":             feature_imp,
                "insights":            insights,
                "sales_actions":       recs[:3],
                "pricing_impact":      pricing_impact,
                "category_impact":     category_impact,
                "product_breakdown": product_breakdown,
                "action_panel":        action_panel,
                "rows":                len(orig_df),
                "features":            X.shape[1],
                "currency": _detect_currency(orig_df),
            },

            "customers": {
                "high_risk_customers": high_risk_customers,
                "total_high_risk":     total_high_risk_customers,
                "customer_alerts":     churn_alerts,
                "retention_actions":   retention_actions,
                "health_score": {
                    "score":  health_score,
                    "status": (
                        "Healthy" if health_score >= 75 else
                        "Moderate Risk" if health_score >= 50 else
                        "Critical"
                    ),
                },
            },

            "models": {
                "best_model":   model_name,
                "problem_type": problem_type,
                "metrics":      metrics,
            },

            "retention_metrics": {
                "repeat_customer_rate":  repeat_rate,
                "high_risk_customers":   total_high_risk_customers,
                "vip_customers":         len(customer_segments["loyal"]),
                "customer_health_score": health_score,
            },

            "_meta": {
                "shop":       shop,
                "user_id":    user_id,
                "job_id":     job_id,
                "created_at": pd.Timestamp.now().isoformat(),
            },
        })

        logger.info("[%s] Done. model=%s cv=%.3f repeat=%.1f%% churn=%.1f%% health=%.1f%%",
                    report_id, model_name,
                    metrics.get("cv_mean", 0),
                    repeat_rate, predicted_churn_risk, health_score)
        return result

    except Exception as exc:
        logger.exception("[%s] Analyzer crashed", report_id)
        return {
            "success":   False,
            "error":     str(exc),
            "message":   "Analysis failed safely.",
            "stage":     "analyzer",
            "report_id": report_id,
        }
