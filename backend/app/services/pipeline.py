from __future__ import annotations

import logging

import numpy as np
import pandas as pd

logger = logging.getLogger(
    "dataagentx.pipeline"
)

_MAX_FEATURES = 60

_LEAKAGE_THRESHOLD = 0.97

_MULTICOL_THRESHOLD = 0.92



# ═══════════════════════════════════════════
# HELPERS
# ═══════════════════════════════════════════

def _is_id_column(
    col: str,
    series: pd.Series,
) -> bool:

    col_lower = col.lower()



    if (

        "id" in col_lower

        or "uuid" in col_lower

        or "transaction" in col_lower

        or "invoice" in col_lower
    ):

        unique_ratio = (
            series.nunique()
            / max(len(series), 1)
        )

        if unique_ratio > 0.9:
            return True



    return False



# ═══════════════════════════════════════════
# DATE FEATURES
# ═══════════════════════════════════════════

def _extract_dates(
    X: pd.DataFrame,
) -> pd.DataFrame:

    X = X.copy()



    for col in list(X.columns):

        try:

            if (

                pd.api.types.is_datetime64_any_dtype(
                    X[col]
                )

                or "date" in col.lower()

                or "time" in col.lower()
            ):

                parsed = pd.to_datetime(
                    X[col],
                    errors="coerce",
                )



                if parsed.notna().mean() > 0.5:

                    # BASIC
                    X[f"{col}_year"] = parsed.dt.year

                    X[f"{col}_month"] = parsed.dt.month

                    X[f"{col}_day"] = parsed.dt.day

                    X[f"{col}_weekday"] = (
                        parsed.dt.dayofweek
                    )

                    X[f"{col}_quarter"] = (
                        parsed.dt.quarter
                    )



                    # WEEKEND
                    X[f"{col}_is_weekend"] = (
                        parsed.dt.dayofweek >= 5
                    ).astype(int)



                    # SEASONALITY
                    X[f"{col}_month_sin"] = np.sin(
                        2
                        * np.pi
                        * parsed.dt.month
                        / 12
                    )

                    X[f"{col}_month_cos"] = np.cos(
                        2
                        * np.pi
                        * parsed.dt.month
                        / 12
                    )



                    # REMOVE RAW DATE
                    X.drop(
                        columns=[col],
                        inplace=True,
                    )

        except Exception:
            continue



    return X



# ═══════════════════════════════════════════
# CATEGORY ENCODING
# ═══════════════════════════════════════════

def _encode_categories(
    X: pd.DataFrame,
) -> pd.DataFrame:

    X = X.copy()



    obj_cols = X.select_dtypes(

        include=[
            "object",
            "category",
            "string",
        ]
    ).columns



    for col in obj_cols:

        try:

            # LIMIT CARDINALITY
            if X[col].nunique() > 50:

                top_vals = (

                    X[col]
                    .value_counts()
                    .nlargest(50)
                    .index
                )

                X[col] = X[col].where(
                    X[col].isin(top_vals),
                    "OTHER",
                )



            X[col] = (
                X[col]
                .astype("category")
                .cat.codes
            )

        except Exception:
            X[col] = 0



    # BOOLS
    bool_cols = X.select_dtypes(
        include="bool"
    ).columns

    for col in bool_cols:
        X[col] = X[col].astype(int)



    return X



# ═══════════════════════════════════════════
# LEAKAGE CONTROL
# ═══════════════════════════════════════════

def _remove_formula_leakage(
    X: pd.DataFrame,
    target: str,
) -> pd.DataFrame:

    target_lower = target.lower()

    drop_cols = []



    # ONLY TRUE LEAKAGE
    if (

        "revenue" in target_lower

        or "sales" in target_lower
    ):

        for col in X.columns:

            col_lower = col.lower()



            if any(

                k in col_lower

                for k in [
                    "profit_margin",
                    "net_profit",
                    "gross_profit",
                    "net_revenue",
                    "revenue_per",
                    "avg_order_value",
                    "subtotal",
                    "line_total",
                    "total_price",
                ]
            ):

                drop_cols.append(col)



    if drop_cols:

        logger.info(
            f"Removed formula leakage: {drop_cols}"
        )

        X = X.drop(
            columns=drop_cols,
            errors="ignore",
        )



    return X



def _remove_leakage(
    X: pd.DataFrame,
    y: pd.Series,
) -> pd.DataFrame:

    drop_cols = []



    SAFE_FEATURES = {

        "price",
        "quantity",
        "discount_percent",
        "rating",
        "shipping_cost",
    }



    for col in X.columns:

        try:

            if X[col].dtype.kind in "biufc":

                corr = abs(
                    X[col].corr(y)
                )



                # KEEP IMPORTANT BUSINESS FEATURES
                if (

                    corr > _LEAKAGE_THRESHOLD

                    and col.lower()
                    not in SAFE_FEATURES
                ):

                    drop_cols.append(col)

        except Exception:
            continue



    if drop_cols:

        logger.info(
            f"Stat leakage removed: {drop_cols}"
        )



    return X.drop(
        columns=drop_cols,
        errors="ignore",
    )



# ═══════════════════════════════════════════
# MULTICOLLINEARITY
# ═══════════════════════════════════════════

def _remove_multicollinearity(
    X: pd.DataFrame,
) -> pd.DataFrame:

    try:

        corr_matrix = X.corr().abs()

        upper = corr_matrix.where(

            np.triu(
                np.ones(corr_matrix.shape),
                k=1,
            ).astype(bool)
        )



        drop_cols = set()



        for col in upper.columns:

            high_corr = upper[col][
                upper[col]
                > _MULTICOL_THRESHOLD
            ]



            for row in high_corr.index:

                if X[row].var() < X[col].var():
                    drop_cols.add(row)
                else:
                    drop_cols.add(col)



        # SAFETY
        if len(drop_cols) > X.shape[1] * 0.3:

            logger.warning(
                "Too many columns removed — skipping"
            )

            return X



        if drop_cols:

            logger.info(
                f"Removed multicollinearity: {list(drop_cols)}"
            )



        return X.drop(
            columns=list(drop_cols),
            errors="ignore",
        )

    except Exception as e:

        logger.warning(
            f"Multicollinearity failed: {e}"
        )

        return X



# ═══════════════════════════════════════════
# FEATURE ENGINEERING
# ═══════════════════════════════════════════

def _add_interactions(
    X: pd.DataFrame,
) -> pd.DataFrame:

    X = X.copy()



    try:

        # CUSTOMER QUALITY
        if "rating" in X.columns:

            X["customer_quality"] = (
                X["rating"] ** 2
            )



        # DISCOUNT STRENGTH
        if "discount_percent" in X.columns:

            X["discount_strength"] = (
                X["discount_percent"]
                / 100
            )



        # SHIPPING
        if "shipping_cost" in X.columns:

            X["shipping_relative"] = (
                X["shipping_cost"]
            )



        # REVENUE INTELLIGENCE
        if (

            "quantity" in X.columns

            and "product_price" in X.columns
        ):

            X["basket_value"] = (

                X["quantity"]

                * X["product_price"]
            )



    except Exception:
        pass



    return X



# ═══════════════════════════════════════════
# MODE FILTER
# ═══════════════════════════════════════════

def _apply_mode_filter(
    X: pd.DataFrame,
    target: str,
    mode: str,
) -> pd.DataFrame:



    if mode == "insight":

        drop_cols = []



        for col in X.columns:

            col_lower = col.lower()



            # REMOVE ONLY DIRECT TARGET CLONES
            if col_lower in [
                "revenue",
                "sales",
                "amount",
            ]:

                drop_cols.append(col)



        if drop_cols:

            logger.info(
                f"Insight mode removed: {drop_cols}"
            )

            X = X.drop(
                columns=drop_cols,
                errors="ignore",
            )



    return X



# ═══════════════════════════════════════════
# MAIN PIPELINE
# ═══════════════════════════════════════════

def prepare_features(

    df: pd.DataFrame,

    target_col: str,

    mode: str = "forecast",

):

    df = df.copy()



    if target_col not in df.columns:

        logger.warning(
            "Target column missing"
        )

        return (
            pd.DataFrame(),
            pd.Series(),
        )



    # TARGET
    if pd.api.types.is_numeric_dtype(
        df[target_col]
    ):

        y = df[target_col].fillna(0)

    else:

        y = (
            df[target_col]
            .astype("category")
            .cat.codes
        )



    # FEATURES
    X = df.drop(
        columns=[target_col]
    )



    # 1️⃣ REMOVE IDS
    drop_cols = [

        col

        for col in X.columns

        if _is_id_column(
            col,
            X[col],
        )
    ]



    if drop_cols:

        logger.info(
            f"Dropped ID columns: {drop_cols}"
        )

        X.drop(
            columns=drop_cols,
            inplace=True,
            errors="ignore",
        )



    # 2️⃣ MODE FILTER
    X = _apply_mode_filter(
        X,
        target_col,
        mode,
    )



    # 3️⃣ REMOVE FORMULA LEAKAGE
    X = _remove_formula_leakage(
        X,
        target_col,
    )



    # 4️⃣ DATE FEATURES
    X = _extract_dates(X)



    # 5️⃣ ENCODE
    X = _encode_categories(X)



    # 6️⃣ NUMERIC CLEAN
    X = X.apply(
        pd.to_numeric,
        errors="coerce",
    )



    for col in X.columns:

        if X[col].dtype.kind in "biufc":

            median = X[col].median()

            X[col] = X[col].fillna(
                median
            )

        else:

            X[col] = X[col].fillna(0)



    # 7️⃣ REMOVE CONSTANTS
    X = X.loc[
        :,
        X.nunique() > 1
    ]



    # 8️⃣ FEATURE ENGINEERING
    X = _add_interactions(X)



    # 9️⃣ REMOVE STAT LEAKAGE
    X = _remove_leakage(X, y)



    # 🔟 MULTICOLLINEARITY
    X = _remove_multicollinearity(X)



    # 11️⃣ FEATURE LIMIT
    if X.shape[1] > _MAX_FEATURES:

        try:

            importance = (

                X.corrwith(y)

                .abs()

                .sort_values(
                    ascending=False
                )
            )

            X = X[
                importance.head(
                    _MAX_FEATURES
                ).index
            ]

        except Exception:

            variance = (

                X.var()

                .sort_values(
                    ascending=False
                )
            )

            X = X[
                variance.head(
                    _MAX_FEATURES
                ).index
            ]



    # FALLBACK
    if X.shape[1] == 0:

        logger.warning(
            "Fallback numeric features"
        )

        num = (

            df.select_dtypes(
                include=np.number
            )

            .drop(
                columns=[target_col],
                errors="ignore",
            )
        )



        if not num.empty:
            X = num.fillna(0)



    logger.info(
        f"Final feature shape: {X.shape}"
    )



    return X, y
