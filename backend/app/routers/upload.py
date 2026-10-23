
import asyncio
import io
import logging
import re
import uuid
from typing import Any

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile

from app.core.auth import get_current_user_id
from app.core.rate_limit import limiter
from app.routers.billing import check_usage_limit

logger = logging.getLogger("dataagentx.upload")
router = APIRouter()

MAX_SIZE_BYTES = 50 * 1024 * 1024
MIN_ROWS = 10
MAX_ROWS = 250_000
SAMPLE_SIZE = 2000
MAX_COLUMNS = 100
UPLOAD_PROCESS_SEMAPHORE = asyncio.Semaphore(2)


# ───────── ACCESS CONTROL ─────────

def _require_upload_access(user_id: str) -> dict[str, Any]:
    """Block expired unpaid users while preserving paid-plan quota semantics."""
    access = check_usage_limit(user_id)

    if access.get("trial_expired") is True:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "trial_expired",
                "message": (
                    "Your free trial has ended. "
                    "Choose a paid plan to continue."
                ),
            },
        )

    if access.get("plan") == "unknown":
        raise HTTPException(
            status_code=403,
            detail={
                "error": "access_verification_failed",
                "message": (
                    "Unable to verify account access. Please try again."
                ),
            },
        )

    return access


# ───────── HELPERS ─────────

def _safe_num(v: Any) -> float | None:
    try:
        value = float(v)
        if not np.isfinite(value):
            return None
        return round(value, 3)
    except (TypeError, ValueError):
        return None


def _find_col(df: pd.DataFrame, keys: list[str]) -> str | None:
    for col in df.columns:
        col_text = str(col).lower()
        if any(key in col_text for key in keys):
            return str(col)
    return None


def _col_type(series: pd.Series) -> str:
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"

    sample = series.dropna().head(20)

    try:
        parsed = pd.to_datetime(sample, errors="coerce")
        if len(sample) > 0 and parsed.notna().mean() > 0.8:
            return "datetime"
    except Exception:
        pass

    return "categorical"


def _read_csv_safe(content: bytes) -> pd.DataFrame:
    return pd.read_csv(io.BytesIO(content), low_memory=False)


def _safe_filename(filename: str | None) -> str:
    name = (filename or "upload.csv").strip()
    name = name.replace("\\", "_").replace("/", "_")
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", name)
    name = name.strip("._") or "upload.csv"

    if not name.lower().endswith(".csv"):
        name = f"{name}.csv"

    return name[:180]


# ───────── EDA ENGINE ─────────

def _run_eda(df: pd.DataFrame) -> dict[str, Any]:
    df_sample = df.sample(min(len(df), SAMPLE_SIZE), random_state=42)

    return {
        "profile": _profile(df_sample),
        "score_data": _quality(df_sample),
        "mode": _mode(df_sample),
        "chart": _chart(df_sample),
    }


def _profile(df: pd.DataFrame) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []

    for col in df.columns:
        series = df[col]
        dtype = _col_type(series)

        prof: dict[str, Any] = {
            "name": str(col),
            "type": dtype,
            "missing": round(float(series.isna().mean() * 100), 1),
            "unique": int(series.nunique()),
            "sample": [str(v) for v in series.dropna().head(3).tolist()],
        }

        if dtype == "numeric":
            prof.update(
                {
                    "min": _safe_num(series.min()),
                    "max": _safe_num(series.max()),
                    "mean": _safe_num(series.mean()),
                    "std": _safe_num(series.std()),
                }
            )

        out.append(prof)

    return out


def _quality(df: pd.DataFrame) -> tuple[int, list[str]]:
    score = 100
    issues: list[str] = []

    for col in df.columns:
        missing = float(df[col].isna().mean())

        if missing > 0.30:
            score -= 15
            issues.append(f"{col}: high missing ({missing:.0%})")
        elif missing > 0.10:
            score -= 5

    duplicate_rate = float(df.duplicated().mean())

    if duplicate_rate > 0.05:
        score -= 10
        issues.append("High duplicate rows")

    if len(df) < 50:
        score -= 10
        issues.append("Small dataset")

    return max(score, 10), issues


def _mode(df: pd.DataFrame) -> str:
    cols = " ".join(str(column).lower() for column in df.columns)

    if "customer" in cols and "date" in cols:
        return "churn"

    if any(k in cols for k in ("sales", "revenue", "amount")):
        return "revenue"

    return "general"


def _chart(df: pd.DataFrame) -> dict[str, Any]:
    try:
        sales = _find_col(df, ["sales", "revenue", "amount", "price"])
        product = _find_col(df, ["product", "category", "item"])
        date = _find_col(df, ["date", "time"])

        if sales and product:
            numeric_sales = pd.to_numeric(df[sales], errors="coerce")
            grouped = (
                pd.DataFrame(
                    {
                        "__group": df[product].astype(str),
                        "__value": numeric_sales,
                    }
                )
                .dropna(subset=["__value"])
                .groupby("__group")["__value"]
                .sum()
                .nlargest(10)
            )

            return {
                "type": "bar",
                "data": [
                    {"label": str(i), "value": _safe_num(v)}
                    for i, v in grouped.items()
                ],
            }

        if sales and date:
            temp = df.copy()
            temp["__date"] = pd.to_datetime(
                temp[date], errors="coerce", utc=True
            ).dt.date
            temp["__sales"] = pd.to_numeric(
                temp[sales], errors="coerce"
            )

            grouped = (
                temp.dropna(subset=["__date", "__sales"])
                .groupby("__date")["__sales"]
                .sum()
                .head(50)
            )

            return {
                "type": "line",
                "data": [
                    {"label": str(i), "value": _safe_num(v)}
                    for i, v in grouped.items()
                ],
            }

        numeric_columns = df.select_dtypes(include=np.number).columns

        if len(numeric_columns):
            col = numeric_columns[0]
            values = pd.to_numeric(df[col], errors="coerce").dropna()

            if len(values) == 0:
                return {"type": None, "data": []}

            hist, edges = np.histogram(values, bins=10)

            return {
                "type": "histogram",
                "data": [
                    {
                        "label": f"{edges[i]:.1f}-{edges[i + 1]:.1f}",
                        "value": int(hist[i]),
                    }
                    for i in range(len(hist))
                ],
            }

    except Exception:
        logger.exception("Chart generation failed")

    return {"type": None, "data": []}


# ───────── STORAGE (MOCK FOR NOW) ─────────

async def upload_to_storage(content: bytes, filename: str) -> str:
    unique_id = uuid.uuid4().hex[:8]
    safe_name = _safe_filename(filename)
    return f"storage://dataagentx/{unique_id}_{safe_name}"


# ───────── ENDPOINT ─────────

@router.post("/")
@limiter.limit("10/minute")
async def upload_file(
    request: Request,
    file: UploadFile = File(...),
    current_user_id: str = Depends(get_current_user_id),
):
    # Backend access gate: expired users cannot bypass the dashboard.
    _require_upload_access(current_user_id)

    filename = _safe_filename(file.filename)

    if not filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="CSV only")

    # Inspect the spooled upload size without copying the entire file into RAM.
    try:
        await file.seek(0)
        file.file.seek(0, 2)
        file_size = file.file.tell()
        await file.seek(0)
    except Exception:
        logger.exception(
            "Failed to inspect upload size for user=%s",
            current_user_id,
        )
        raise HTTPException(
            status_code=400,
            detail="Unable to read uploaded file",
        )

    if file_size <= 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    if file_size > MAX_SIZE_BYTES:
        raise HTTPException(
            status_code=400,
            detail=(
                "File too large. Maximum size is "
                f"{MAX_SIZE_BYTES // (1024 * 1024)}MB."
            ),
        )

    # Prevent several large CSVs from entering pandas simultaneously.
    async with UPLOAD_PROCESS_SEMAPHORE:
        try:
            content = await file.read()
        except Exception:
            logger.exception(
                "Upload read failed for user=%s",
                current_user_id,
            )
            raise HTTPException(
                status_code=400,
                detail="Unable to read uploaded file",
            )

        try:
            # Parse only one row beyond the maximum so huge-row-count CSVs
            # cannot create an arbitrarily large dataframe.
            df = pd.read_csv(
                io.BytesIO(content),
                low_memory=False,
                nrows=MAX_ROWS + 1,
            )
        except Exception:
            logger.exception(
                "CSV parsing failed for user=%s",
                current_user_id,
            )
            raise HTTPException(
                status_code=400,
                detail="Invalid CSV format",
            )

        if df.empty:
            raise HTTPException(
                status_code=400,
                detail="CSV contains no data rows",
            )

        if len(df) > MAX_ROWS:
            raise HTTPException(
                status_code=400,
                detail=f"Too many rows. Maximum is {MAX_ROWS:,}.",
            )

        if len(df) < MIN_ROWS:
            raise HTTPException(
                status_code=400,
                detail=f"Too few rows. Minimum is {MIN_ROWS}.",
            )

        # Reject rather than silently truncating columns.
        if df.shape[1] > MAX_COLUMNS:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Too many columns. Maximum is {MAX_COLUMNS}, "
                    f"but this file contains {df.shape[1]}."
                ),
            )

        try:
            file_url = await upload_to_storage(content, filename)
        except Exception:
            logger.exception(
                "Storage upload failed for user=%s",
                current_user_id,
            )
            raise HTTPException(
                status_code=500,
                detail="Failed to store uploaded file",
            )

        try:
            eda_results = await asyncio.to_thread(_run_eda, df)
            score, issues = eda_results["score_data"]
        except Exception:
            logger.exception(
                "EDA failed for user=%s",
                current_user_id,
            )
            raise HTTPException(
                status_code=500,
                detail="Failed to analyze uploaded CSV",
            )

    return {
        "status": "success",
        "file_url": file_url,
        "rows": len(df),
        "columns": len(df.columns),
        "quality_score": score,
        "issues": issues,
        "mode": eda_results["mode"],
        "chart": eda_results["chart"],
        "column_profiles": eda_results["profile"],
        "ready": score >= 40,
    }
