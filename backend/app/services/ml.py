"""
DataAgent X — ml.py (production-ready)
Fixes:
  1. detect_leakage: removed wrong rule dropping product_price/quantity
  2. train_models: removed over-strict filter (test_score < base_score)
     was eliminating tree models unfairly on small datasets
  3. Feature name cleaning added properly
  4. All 7+ models in registry with regularisation
  5. Flat metrics dict with all keys frontend needs
"""
from __future__ import annotations
import os, logging, warnings
import numpy as np
import pandas as pd
import joblib
from sklearn.base import clone
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import TimeSeriesSplit, KFold
from sklearn.dummy import DummyRegressor, DummyClassifier
from sklearn.model_selection import StratifiedKFold
from sklearn.ensemble import (
    RandomForestRegressor, RandomForestClassifier,
    ExtraTreesRegressor, ExtraTreesClassifier,
    GradientBoostingRegressor, GradientBoostingClassifier,
)
from sklearn.linear_model import Ridge, ElasticNet, LogisticRegression
from sklearn.metrics import (
    r2_score, f1_score, mean_absolute_error,
    mean_absolute_percentage_error, accuracy_score,
)

try:
    from lightgbm import LGBMRegressor, LGBMClassifier; HAS_LGB = True
except ImportError: HAS_LGB = False
try:
    from xgboost import XGBRegressor, XGBClassifier; HAS_XGB = True
except ImportError: HAS_XGB = False
try:
    from catboost import CatBoostRegressor, CatBoostClassifier; HAS_CAT = True
except ImportError: HAS_CAT = False

warnings.filterwarnings("ignore")
logger = logging.getLogger("dataagentx.ml")

TRAIN_RATIO  = 0.8
CV_SPLITS    = 5
OVERFIT_HARD = 0.30   # only reject truly catastrophic overfit
MIN_TEST     = 5

# Columns that are ALWAYS leakage — derived FROM the target mathematically
_DERIVED_LEAKY = {
    "profit","gross_profit","net_profit","profit_margin","margin","net_margin",
    "discounted_price","final_price","sale_price","selling_price","net_price",
    "after_discount","effective_price","discount_amount","net_revenue",
    "subtotal","line_total","order_total","total_price",
    "revenue_per_unit","revenue_per_order","revenue_per_customer",
    "sales_per_order","avg_order_value","gmv_per_order",
    "target_enc","target_mean","target_encoded",
}

_CORR_THRESH = 0.97


# ═══════════════════════════════════════════
# LEAKAGE DETECTION
# ═══════════════════════════════════════════
def detect_leakage(df, target):
    """
    Drop ONLY mathematically derived columns.
    product_price, quantity, discount_percent are REAL features — never drop them.
    """
    warnings_list, drop_cols = [], []

    for col in df.columns:
        if col == target:
            continue
        normalized = col.lower().replace(" ","_").replace("-","_")
        # Exact match OR partial match for compound names
        if normalized in _DERIVED_LEAKY or any(
            lk in normalized for lk in _DERIVED_LEAKY if len(lk) > 7
        ):
            drop_cols.append(col)
            warnings_list.append(f"Dropped '{col}' (derived from target)")

    # Statistical safety net — near-perfect correlation only
    num = df.select_dtypes(include=np.number)
    if target in num.columns:
        for col in num.columns:
            if col == target or col in drop_cols:
                continue
            try:
                corr = abs(num[col].corr(num[target]))
                if corr > _CORR_THRESH:
                    drop_cols.append(col)
                    warnings_list.append(f"{col} mirrors target ({corr:.2f})")
            except Exception:
                pass

    return list(set(drop_cols)), " | ".join(warnings_list) if warnings_list else None


# ═══════════════════════════════════════════
# DETECTION HELPERS
# ═══════════════════════════════════════════
def detect_target(df, mode="general"):
    revenue_kw = ["revenue","sales","gmv","weekly_sales","total_amount","income"]
    churn_kw   = ["churn","is_returned","cancelled","refunded","unsubscribed"]

    if mode == "revenue":
        for kw in revenue_kw:
            for col in df.columns:
                if kw in col.lower() and "id" not in col.lower():
                    return col
        return None

    if mode == "churn":
        for kw in churn_kw:
            for col in df.columns:
                if kw in col.lower():
                    return col
        return None

    for kw in revenue_kw + churn_kw:
        for col in df.columns:
            if kw in col.lower() and "id" not in col.lower():
                return col

    valid = [c for c in df.select_dtypes(include=np.number).columns
             if not any(k in c.lower() for k in ("id","date","time","index"))]
    return valid[-1] if valid else df.columns[-1]


def detect_problem_type(y):
    unique = y.dropna().unique()
    if set(unique).issubset({0,1}) or (len(unique)<=10 and len(unique)/len(y)<0.05):
        return "classification"
    return "regression"


def detect_industry(df):
    cols = " ".join(df.columns).lower()
    if any(k in cols for k in ["shopify","shop"]):        return "shopify"
    if any(k in cols for k in ["product","category","cart"]): return "ecommerce"
    if any(k in cols for k in ["churn","mrr","subscription"]): return "saas"
    if any(k in cols for k in ["store","weekly_sales"]):  return "retail"
    return "general"


# ═══════════════════════════════════════════
# SCORING
# ═══════════════════════════════════════════
def _score(y_true, y_pred, problem_type):
    try:
        if problem_type == "regression":
            return float(r2_score(y_true, y_pred))
        return float(f1_score(y_true, y_pred, average="weighted", zero_division=0))
    except Exception:
        return -1.0

def _holdout_metrics(y_true, y_pred, problem_type):
    if problem_type == "regression":
        out = {
            "r2":  round(float(r2_score(y_true, y_pred)), 4),
            "mae": round(float(mean_absolute_error(y_true, y_pred)), 4),
        }
        try:
            out["mape"] = round(float(mean_absolute_percentage_error(y_true,y_pred))*100, 2)
        except Exception:
            pass
        return out
    return {
        "f1":       round(float(f1_score(y_true,y_pred,average="weighted",zero_division=0)),4),
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
    }


# ═══════════════════════════════════════════
# MODEL REGISTRY — 7+ models with regularisation
# ═══════════════════════════════════════════
def _get_models(problem_type):
    _LGB = dict(n_estimators=300, learning_rate=0.05, max_depth=5,
                num_leaves=31, min_child_samples=20,
                reg_alpha=0.1, reg_lambda=1.0, verbose=-1,
                random_state=42, n_jobs=-1)
    _XGB = dict(n_estimators=300, learning_rate=0.05, max_depth=5,
                subsample=0.8, colsample_bytree=0.8,
                reg_alpha=0.1, reg_lambda=1.0,
                verbosity=0, random_state=42, n_jobs=-1)
    _CAT = dict(iterations=300, learning_rate=0.05, depth=5,
                l2_leaf_reg=3.0, verbose=0, random_seed=42)

    if problem_type == "regression":
        m = {
            "RandomForest":  RandomForestRegressor(n_estimators=200, max_depth=8, min_samples_leaf=5, random_state=42, n_jobs=-1),
            "ExtraTrees":    ExtraTreesRegressor(n_estimators=200, max_depth=8, min_samples_leaf=5, random_state=42, n_jobs=-1),
            "GradientBoost": GradientBoostingRegressor(n_estimators=200, learning_rate=0.05, max_depth=4, random_state=42),
            "Ridge":         make_pipeline(StandardScaler(), Ridge(alpha=1.0)),
            "ElasticNet":    make_pipeline(StandardScaler(), ElasticNet(alpha=0.1, l1_ratio=0.5, max_iter=2000)),
        }
        if HAS_LGB: m["LightGBM"] = LGBMRegressor(**_LGB)
        if HAS_XGB: m["XGBoost"]  = XGBRegressor(**_XGB)
        if HAS_CAT: m["CatBoost"] = CatBoostRegressor(**_CAT)
    else:
        m = {
            "RandomForest":  RandomForestClassifier(n_estimators=200, max_depth=8, min_samples_leaf=5, random_state=42, n_jobs=-1),
            "ExtraTrees":    ExtraTreesClassifier(n_estimators=200, max_depth=8, min_samples_leaf=5, random_state=42, n_jobs=-1),
            "GradientBoost": GradientBoostingClassifier(n_estimators=200, learning_rate=0.05, max_depth=4, random_state=42),
            "Logistic":      make_pipeline(StandardScaler(), LogisticRegression(C=0.5, max_iter=1000, random_state=42)),
        }
        if HAS_LGB: m["LightGBM"] = LGBMClassifier(**_LGB)
        if HAS_XGB: m["XGBoost"]  = XGBClassifier(**{**_XGB, "eval_metric":"logloss"})
        if HAS_CAT: m["CatBoost"] = CatBoostClassifier(**_CAT)
    return m

# ═══════════════════════════════════════════
# TRAINING ENGINE
# ═══════════════════════════════════════════

def train_models(
    X,
    y,
    problem_type,
    data_type="cross_section",
):

    # ─────────────────────────────────────
    # SAFETY CHECKS
    # ─────────────────────────────────────

    if len(X) < 20:
        raise ValueError(
            f"Need ≥20 rows, got {len(X)}"
        )

    if X.shape[1] < 2:
        raise ValueError(
            "Need at least 2 usable features"
        )

    split = int(len(X) * TRAIN_RATIO)

    if len(X) - split < MIN_TEST:
        raise ValueError(
            "Test set too small"
        )



    # ─────────────────────────────────────
    # TRAIN / TEST SPLIT
    # ─────────────────────────────────────

    X_tr = X.iloc[:split].copy()
    X_te = X.iloc[split:].copy()

    y_tr = y.iloc[:split].copy()
    y_te = y.iloc[split:].copy()



    # ─────────────────────────────────────
    # CROSS VALIDATION
    # ─────────────────────────────────────

    if data_type == "time_series":

        cv = TimeSeriesSplit(
            n_splits=CV_SPLITS
        )

    else:

        cv = (

            StratifiedKFold(
                n_splits=CV_SPLITS,
                shuffle=True,
                random_state=42,
            )

            if problem_type == "classification"

            else KFold(
                n_splits=CV_SPLITS,
                shuffle=True,
                random_state=42,
            )
        )



    # ─────────────────────────────────────
    # BASELINE MODEL
    # ─────────────────────────────────────

    baseline = (

        DummyRegressor(
            strategy="mean"
        )

        if problem_type == "regression"

        else DummyClassifier(
            strategy="most_frequent"
        )
    )

    baseline.fit(X_tr, y_tr)

    base_score = _score(
        y_te,
        baseline.predict(X_te),
        problem_type,
    )



    # ─────────────────────────────────────
    # TRACKING
    # ─────────────────────────────────────

    best_model = baseline

    best_name = "Baseline"

    best_cv = -np.inf

    best_result = {}

    all_results = []



    # ─────────────────────────────────────
    # MODEL TRAINING LOOP
    # ─────────────────────────────────────

    for name, base_model in _get_models(problem_type).items():

        try:

            cv_scores = []



            # ─────────────────────────────
            # CROSS VALIDATION LOOP
            # ─────────────────────────────

            for tr_idx, val_idx in cv.split(
                X_tr,
                y_tr if problem_type == "classification" else None
            ):

                m = clone(base_model)

                m.fit(
                    X_tr.iloc[tr_idx],
                    y_tr.iloc[tr_idx],
                )

                pred = m.predict(
                    X_tr.iloc[val_idx]
                )

                score = _score(
                    y_tr.iloc[val_idx],
                    pred,
                    problem_type,
                )

                cv_scores.append(score)



            cv_mean = (
                float(np.nanmean(cv_scores))
                if cv_scores
                else 0.0
            )

            cv_std = (
                float(np.nanstd(cv_scores))
                if cv_scores
                else 0.0
            )



            # ─────────────────────────────
            # FINAL FIT
            # ─────────────────────────────

            model = clone(base_model)

            model.fit(X_tr, y_tr)



            # ─────────────────────────────
            # TRAIN / TEST SCORES
            # ─────────────────────────────

            train_pred = model.predict(X_tr)

            test_pred = model.predict(X_te)

            train_s = _score(
                y_tr,
                train_pred,
                problem_type,
            )

            test_s = _score(
                y_te,
                test_pred,
                problem_type,
            )

            gap = round(
                abs(train_s - test_s),
                4,
            )



            # ─────────────────────────────
            # OVERFIT REJECTION
            # ─────────────────────────────

            if gap >= OVERFIT_HARD:

                logger.warning(
                    "%s rejected: gap=%.3f",
                    name,
                    gap,
                )

                continue



            # ─────────────────────────────
            # MODEL RESULT
            # ─────────────────────────────

            result = {

                "model":
                name,

                "cv_mean":
                round(cv_mean, 4),

                "cv_std":
                round(cv_std, 4),

                "train_score":
                round(train_s, 4),

                "test_score":
                round(test_s, 4),

                "overfitting_gap":
                gap,

                "overfitting_status":
                (
                    "Good"
                    if gap < 0.08
                    else "Moderate"
                    if gap < 0.15
                    else "Watch"
                ),
            }

            all_results.append(result)



            logger.info(
                "%s cv=%.3f±%.3f train=%.3f test=%.3f gap=%.3f",
                name,
                cv_mean,
                cv_std,
                train_s,
                test_s,
                gap,
            )



            # ─────────────────────────────
            # BEST MODEL SELECTION
            # ─────────────────────────────

            if cv_mean > best_cv:

                best_cv = cv_mean

                best_model = model

                best_name = name

                best_result = result



        except Exception as exc:

            logger.warning(
                "%s failed: %s",
                name,
                exc,
            )



    # ─────────────────────────────────────
    # FALLBACK
    # ─────────────────────────────────────

    if not all_results:

        logger.warning(
            "All models failed → using baseline"
        )

        all_results = [{

            "model":
            "Baseline",

            "cv_mean":
            round(base_score, 4),

            "cv_std":
            0.0,

            "train_score":
            round(base_score, 4),

            "test_score":
            round(base_score, 4),

            "overfitting_gap":
            0.0,

            "overfitting_status":
            "Good",

        }]

        best_result = all_results[0]



    # ─────────────────────────────────────
    # SAVE MODEL
    # ─────────────────────────────────────

    os.makedirs(
        "models",
        exist_ok=True,
    )

    model_path = (
        f"models/{best_name.lower()}_model.pkl"
    )

    joblib.dump(
        best_model,
        model_path,
    )



    logger.info(
        "Winner: %s (cv=%.4f)",
        best_name,
        best_cv,
    )



    # ─────────────────────────────────────
    # HOLDOUT METRICS
    # ─────────────────────────────────────

    holdout = _holdout_metrics(
        y_te,
        best_model.predict(X_te),
        problem_type,
    )

    gap = best_result.get(
        "overfitting_gap",
        0.0,
    )



    # ─────────────────────────────────────
    # BUSINESS SCORE
    # ─────────────────────────────────────

    business_score = round(

        (
            best_result.get(
                "test_score",
                0,
            ) * 0.5

            +

            best_result.get(
                "cv_mean",
                0,
            ) * 0.5

        ) * 100,

        1,
    )



    # ─────────────────────────────────────
    # FINAL METRICS
    # ─────────────────────────────────────

    metrics = {

        "cv_mean":
        round(
            best_result.get(
                "cv_mean",
                0.0,
            ),
            4,
        ),

        "cv_std":
        round(
            best_result.get(
                "cv_std",
                0.0,
            ),
            4,
        ),

        "train_score":
        round(
            best_result.get(
                "train_score",
                0.0,
            ),
            4,
        ),

        "test_score":
        round(
            best_result.get(
                "test_score",
                0.0,
            ),
            4,
        ),

        "overfitting_gap":
        gap,

        "overfitting_status":
        (
            "Good"
            if gap < 0.08
            else "Moderate"
            if gap < 0.15
            else "High Risk"
        ),

        "holdout":
        holdout,

        "all_models":
        all_results,

        "baseline_score":
        round(base_score, 4),

        "business_score":
        business_score,

        "model_path":
        model_path,
    }



    return (
        best_name,
        best_cv,
        best_model,
        metrics,
    )












# ═══════════════════════════════════════════
# FEATURE IMPORTANCE + BUSINESS INTELLIGENCE
# ═══════════════════════════════════════════

# ──────────────────────────────────────────
# NAME NORMALIZATION
# ──────────────────────────────────────────

_NAME_MAP = {

    # TIME FEATURES
    "month_sin": "Seasonality",
    "month_cos": "Seasonality",
    "order_sin": "Seasonality",
    "order_cos": "Seasonality",
    "month": "Seasonality",
    "weekday": "Day of Week",
    "quarter": "Quarterly Trend",
    "week_of": "Week of Year",
    "is_weekend": "Weekend Effect",

    # CUSTOMER FEATURES
    "recency": "Customer Recency",
    "frequency": "Purchase Frequency",
    "monetary": "Customer Value",

    # TREND FEATURES
    "lag": "Recent Trend",
    "rolling": "Moving Average",

    # ECOMMERCE
    "price": "Pricing",
    "quantity": "Sales Volume",
    "discount": "Discount Strategy",
    "category": "Product Category",
    "payment": "Payment Method",
    "shipping": "Shipping Cost",
    "rating": "Customer Rating",
    "customer_id": "Customer Behavior",
    "order_id":    "Order Patterns",
}


def _clean_name(raw: str) -> str:

    lower = raw.lower()

    for kw, label in _NAME_MAP.items():

        if kw in lower:
            return label

    cleaned = (

        raw.replace("_sin", "")
           .replace("_cos", "")
           .replace("order_date_", "")
           .replace("_", " ")
           .strip()
    )

    return cleaned.title()



# ──────────────────────────────────────────
# FEATURE IMPORTANCE
# ──────────────────────────────────────────

def get_feature_importance(model, X):

    try:

        actual = model

        # PIPELINE SUPPORT
        if hasattr(model, "steps"):
            actual = model.steps[-1][1]



        # TREE MODELS
        if hasattr(actual, "feature_importances_"):

            imp = np.array(
                actual.feature_importances_,
                dtype=float,
            )



        # LINEAR MODELS
        elif hasattr(actual, "coef_"):

            coef = np.array(
                actual.coef_,
                dtype=float,
            )

            imp = np.abs(
                coef[0]
                if coef.ndim > 1
                else coef
            )

        else:
            return []



        # SAFETY
        if len(imp) != len(X.columns):
            return []



        # NORMALIZE
        imp = imp / (
            np.sum(imp) + 1e-9
        )



        # SORT
        pairs = sorted(
            zip(X.columns, imp),
            key=lambda x: x[1],
            reverse=True,
        )



   
            # REMOVE NOISE + ID COLUMNS
        _SKIP_COLS = {
            "customer_id", "customer id", "order_id", "order id",
            "id", "index", "row", "unnamed"
        }
        
        pairs = [
            (k, v)
            for k, v in pairs
            if v > 0.015
            and not any(
                skip in k.lower()
                for skip in ["_id", " id", "index", "unnamed"]
            )
        ]
        


        # CLEAN + GROUP
        seen = set()

        output = []

        for raw, val in pairs:

            label = _clean_name(raw)

            if label in seen:
                continue

            seen.add(label)

            output.append({

                "feature": label,

                "importance":
                round(float(val), 4),

            })

            if len(output) >= 8:
                break



        return output

    except Exception as exc:

        logger.warning(
            f"Feature importance failed: {exc}"
        )

        return []



# ──────────────────────────────────────────
# CORRELATIONS
# ──────────────────────────────────────────

def get_correlations(df, target):

    try:

        num = df.select_dtypes(
            include=np.number
        )

        if target not in num.columns:
            return []



        corr = (

            num.corr()[target]

            .drop(
                target,
                errors="ignore",
            )

            .abs()
        )



        pairs = corr.sort_values(
            ascending=False
        ).head(6)



        return [

            {
                "feature":
                _clean_name(str(col)),

                "correlation":
                round(float(val), 4),
            }

            for col, val in pairs.items()
        ]

    except Exception:

        return []



# ═══════════════════════════════════════════
# INSIGHTS
# ═══════════════════════════════════════════

def generate_driver_insights(
    feature_imp,
    correlations,
    df=None,
    target=None,
    industry=None,
):

    if not feature_imp:
        return [
            "No strong performance drivers detected."
        ]



    insights = []



    # INDUSTRY CONTEXT
    if industry in ["shopify", "ecommerce"]:

        insights.append(
            "Revenue performance is primarily influenced by product mix, pricing, and customer purchasing behavior."
        )

    elif industry == "saas":

        insights.append(
            "Retention and expansion revenue are the primary growth drivers."
        )



    # MAIN DRIVER
    top = feature_imp[0]["feature"].lower()



    if "pricing" in top:

        insights.append(
            "Pricing strategy is strongly influencing revenue performance."
        )

    elif "sales volume" in top:

        insights.append(
            "Sales volume is the largest contributor to growth."
        )

    elif "discount" in top:

        insights.append(
            "Discount usage is significantly impacting customer purchasing behavior."
        )

    elif "customer" in top:

        insights.append(
            "Customer behavior patterns are shaping long-term revenue performance."
        )

    else:

        insights.append(
            f"{feature_imp[0]['feature']} is strongly impacting business performance."
        )



    # SECOND DRIVER
    if len(feature_imp) > 1:

        second = feature_imp[1]["feature"].lower()

        if "category" in second:

            insights.append(
                "Product category mix is affecting revenue consistency."
            )

        elif "payment" in second:

            insights.append(
                "Payment preferences are influencing conversion efficiency."
            )

        elif "rating" in second:

            insights.append(
                "Customer satisfaction signals are impacting repeat purchases."
            )



    # CORRELATION
    if correlations:

        top_corr = correlations[0]

        if top_corr["correlation"] > 0.5:

            insights.append(
                f"{top_corr['feature']} shows a strong statistical relationship with {target}."
            )



    return insights[:5]



# ═══════════════════════════════════════════
# ACTION PANEL
# ═══════════════════════════════════════════

def generate_action_panel(
    feature_imp,
    correlations,
):

    if not feature_imp:

        return {

            "opportunity":
            "Collect additional operational data.",

            "risk":
            "Model confidence is limited due to weak signals.",

            "action":
            "Improve data quality and business tracking.",
        }



    top = feature_imp[0]["feature"].lower()



    # OPPORTUNITY
    if "sales volume" in top:

        opportunity = (
            "Increase average order value"
        )

    elif "pricing" in top:

        opportunity = (
            "Optimize pricing strategy"
        )

    elif "discount" in top:

        opportunity = (
            "Improve promotional efficiency"
        )

    elif "category" in top:

        opportunity = (
            "Expand high-performing product categories"
        )

    else:

        opportunity = (
            f"Improve {feature_imp[0]['feature']} performance"
        )



    # RISK
    risk = (
        "Revenue growth may become unstable due to inconsistent customer behavior."
    )

    if correlations:

        corr = correlations[0]

        if corr["correlation"] < 0.3:

            risk = (
                "No dominant growth driver detected."
            )

        elif "discount" in corr["feature"].lower():

            risk = (
                "Heavy discounting may reduce profit margins."
            )



    # ACTION
    if "sales volume" in top:

        action = (
            "Introduce bundles and upsell campaigns."
        )

    elif "pricing" in top:

        action = (
            "Run pricing experiments and monitor conversion changes."
        )

    elif "discount" in top:

        action = (
            "Shift from blanket discounts to targeted campaigns."
        )

    else:

        action = (
            "Run controlled A/B experiments on key drivers."
        )



    return {

        "opportunity": opportunity,

        "risk": risk,

        "action": action,
    }



# ═══════════════════════════════════════════
# RECOMMENDATIONS
# ═══════════════════════════════════════════

def generate_recommendations(
    feature_imp,
    df=None,
    target=None,
):

    if not feature_imp:

        return [
            "Improve dataset quality to generate stronger business insights."
        ]



    recs = []

    top = feature_imp[0]["feature"].lower()



    # PRICING
    if "pricing" in top:

        recs.extend([

            "Optimize pricing using demand patterns and conversion data.",

            "Test incremental pricing adjustments on top-selling products.",

            "Identify price-sensitive customer segments.",

        ])



    # SALES VOLUME
    elif "sales volume" in top:

        recs.extend([

            "Increase average order value using bundles and upsells.",

            "Promote high-performing products more aggressively.",

            "Use volume incentives to encourage larger purchases.",

        ])



    # DISCOUNTS
    elif "discount" in top:

        recs.extend([

            "Reduce blanket discounts and personalize promotions.",

            "Track discount ROI more aggressively.",

            "Use retention-based offers instead of broad campaigns.",

        ])



    # CATEGORY
    elif "category" in top:

        recs.extend([

            "Focus marketing spend on high-performing categories.",

            "Reduce investment in weak-performing categories.",

            "Expand inventory for fast-growing segments.",

        ])



    # CUSTOMER
    elif "customer" in top:

        recs.extend([

            "Improve retention through loyalty campaigns.",

            "Segment customers by purchase behavior.",

            "Re-engage inactive users using targeted messaging.",

        ])



    # FALLBACK
    else:

        recs.extend([

            f"Improve {feature_imp[0]['feature']} performance using controlled experimentation.",

            "Continuously monitor operational performance trends.",

            "Run A/B tests on high-impact business variables.",

        ])



    # SECONDARY DRIVER BOOST
    if len(feature_imp) > 1:

        second = feature_imp[1]["feature"].lower()

        if "discount" in second:

            recs.append(
                "Optimize discount allocation to maximize margins."
            )

        elif "pricing" in second:

            recs.append(
                "Refine pricing strategy using elasticity analysis."
            )

        elif "category" in second:

            recs.append(
                "Improve product mix balance for stable revenue growth."
            )



    return recs[:5]
