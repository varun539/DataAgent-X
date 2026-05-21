from __future__ import annotations

import logging

import numpy as np
import pandas as pd

logger = logging.getLogger(
    "dataagentx.preprocess"
)

# ═══════════════════════════════════════════
# COLUMN CLEANING
# ═══════════════════════════════════════════

def _clean_columns(
    df: pd.DataFrame,
) -> pd.DataFrame:

    df = df.copy()

    df.columns = (

        df.columns.astype(str)

        .str.strip()

        .str.lower()

        .str.replace(" ", "_")

        .str.replace("-", "_")

        .str.replace("/", "_")

        .str.replace(r"[^a-zA-Z0-9_]", "", regex=True)
    )

    return df



# ═══════════════════════════════════════════
# BASIC CLEAN
# ═══════════════════════════════════════════

def _clean(
    df: pd.DataFrame,
) -> pd.DataFrame:

    df = df.copy()

    # REMOVE INF
    df = df.replace(
        [np.inf, -np.inf],
        np.nan,
    )

    # REMOVE EMPTY
    df = df.dropna(
        axis=1,
        how="all",
    )

    df = df.dropna(
        axis=0,
        how="all",
    )

    # REMOVE DUPLICATES
    df = df.drop_duplicates()

    return df



# ═══════════════════════════════════════════
# MODE DETECTION
# ═══════════════════════════════════════════

def _detect_mode(
    df: pd.DataFrame,
) -> str:

    cols = " ".join(
        df.columns
    ).lower()



    # CHURN
    if any(

        k in cols

        for k in [
            "churn",
            "retention",
            "subscription",
            "inactive",
            "cancelled",
        ]
    ):

        return "churn"



    # REVENUE
    if any(

        k in cols

        for k in [
            "revenue",
            "sales",
            "gmv",
            "income",
            "profit",
        ]
    ):

        return "revenue"



    return "general"



# ═══════════════════════════════════════════
# DATE PARSING
# ═══════════════════════════════════════════

def _parse_dates(
    df: pd.DataFrame,
):

    df = df.copy()

    best_col = None

    best_ratio = 0



    for col in df.columns:

        try:

            # ONLY CHECK POSSIBLE DATE COLS
            if (

                df[col].dtype == object

                or "date" in col

                or "time" in col
            ):

                parsed = pd.to_datetime(

                    df[col],

                    errors="coerce",

                    infer_datetime_format=True,
                )

                ratio = parsed.notna().mean()



                # BEST DATE COLUMN
                if ratio > best_ratio and ratio > 0.6:

                    best_col = col

                    best_ratio = ratio

                    df[col] = parsed

        except Exception:
            continue



    # SORT ONLY ONCE
    if best_col:

        df = (

            df.sort_values(
                by=best_col
            )

            .reset_index(drop=True)
        )

        logger.info(
            f"Parsed & sorted by date: {best_col}"
        )



        # TIME FEATURES
        try:

            dt = df[best_col]

            df["month"] = dt.dt.month

            df["weekday"] = dt.dt.weekday

            df["quarter"] = dt.dt.quarter

            df["is_weekend"] = (
                dt.dt.weekday >= 5
            ).astype(int)

        except Exception:
            pass



    return df



# ═══════════════════════════════════════════
# OUTLIER HANDLING
# ═══════════════════════════════════════════

def _clip_outliers(
    df: pd.DataFrame,
) -> pd.DataFrame:

    df = df.copy()



    for col in df.select_dtypes(
        include=np.number
    ):



        # SKIP LOW VARIANCE
        if df[col].nunique() <= 5:
            continue



        # SKIP TARGET-LIKE
        if any(

            k in col.lower()

            for k in [
                "revenue",
                "sales",
                "profit",
                "target",
                "churn",
            ]
        ):
            continue



        try:

            q1 = df[col].quantile(0.01)

            q99 = df[col].quantile(0.99)



            if q1 < q99:

                df[col] = df[col].clip(
                    q1,
                    q99,
                )

        except Exception:
            continue



    return df



# ═══════════════════════════════════════════
# MISSING VALUES
# ═══════════════════════════════════════════

def _handle_missing(
    df: pd.DataFrame,
) -> pd.DataFrame:

    df = df.copy()



    for col in df.columns:



        # NUMERIC
        if df[col].dtype.kind in "biufc":

            missing_ratio = (
                df[col]
                .isna()
                .mean()
            )



            # MOSTLY EMPTY
            if missing_ratio > 0.5:

                df[col] = df[col].fillna(0)



            # NORMAL
            else:

                median = df[col].median()

                df[col] = df[col].fillna(
                    median
                )



        # CATEGORICAL
        else:

            mode = df[col].mode()

            fill = (
                mode.iloc[0]
                if not mode.empty
                else "UNKNOWN"
            )

            df[col] = df[col].fillna(fill)



    return df



# ═══════════════════════════════════════════
# DOMAIN CLEAN
# ═══════════════════════════════════════════

def _light_domain_clean(
    df: pd.DataFrame,
) -> pd.DataFrame:

    df = df.copy()



    # CONSTANT COLS
    drop_cols = [

        col

        for col in df.columns

        if df[col].nunique(
            dropna=True
        ) <= 1
    ]



    if drop_cols:

        logger.info(
            f"Dropped constant columns: {drop_cols}"
        )

        df = df.drop(
            columns=drop_cols,
            errors="ignore",
        )



    return df



# ═══════════════════════════════════════════
# SHOPIFY HELPERS
# ═══════════════════════════════════════════

def _shopify_features(
    df: pd.DataFrame,
) -> pd.DataFrame:

    df = df.copy()



    try:

        # AUTO REVENUE
        if (

            "revenue" not in df.columns

            and "product_price" in df.columns

            and "quantity" in df.columns
        ):

            df["revenue"] = (
                df["product_price"]
                * df["quantity"]
            )



        # DISCOUNTED REVENUE
        if (

            "discount_percent" in df.columns

            and "revenue" in df.columns
        ):

            df["net_revenue"] = (

                df["revenue"]

                * (
                    1
                    - (
                        df["discount_percent"]
                        / 100
                    )
                )
            )



    except Exception:
        pass



    return df



# ═══════════════════════════════════════════
# MAIN PREPROCESS
# ═══════════════════════════════════════════

def adaptive_preprocess(

    df: pd.DataFrame,

    mode: str = "auto",

):

    logger.info(
        "Starting preprocessing..."
    )



    # 1️⃣ CLEAN COLUMNS
    df = _clean_columns(df)



    # 2️⃣ BASIC CLEAN
    df = _clean(df)



    # 3️⃣ MODE DETECT
    if mode == "auto":

        mode = _detect_mode(df)



    # 4️⃣ DATE PARSING
    df = _parse_dates(df)



    # 5️⃣ SHOPIFY FEATURES
    df = _shopify_features(df)



    # 6️⃣ OUTLIERS
    df = _clip_outliers(df)



    # 7️⃣ REMOVE CONSTANTS
    df = _light_domain_clean(df)



    # 8️⃣ MISSING VALUES
    df = _handle_missing(df)



    logger.info(
        f"Preprocess complete | mode={mode} | shape={df.shape}"
    )



    return df, mode
