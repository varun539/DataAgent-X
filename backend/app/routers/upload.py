"""
DataAgent X — upload.py (FINAL PRODUCTION SAFE)
"""

from __future__ import annotations
import io, logging, asyncio, uuid
from typing import Any

import numpy as np
import pandas as pd
from fastapi import APIRouter, File, HTTPException, UploadFile

logger = logging.getLogger("dataagentx.upload")
router = APIRouter()

MAX_SIZE_BYTES = 50 * 1024 * 1024
MIN_ROWS = 10
SAMPLE_SIZE = 2000
MAX_COLUMNS = 100   # 💀 prevent explosion

# ───────── HELPERS ─────────

def _safe_num(v):
    try:
        return round(float(v), 3)
    except:
        return None

def _find_col(df, keys):
    for c in df.columns:
        if any(k in c.lower() for k in keys):
            return c
    return None

def _col_type(series: pd.Series) -> str:
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"

    sample = series.dropna().head(20)

    try:
        parsed = pd.to_datetime(sample, errors="coerce")
        if parsed.notna().mean() > 0.8:
            return "datetime"
    except:
        pass

    return "categorical"

def _read_csv_safe(content: bytes):
    return pd.read_csv(io.BytesIO(content), low_memory=False)

# ───────── EDA ENGINE ─────────

def _run_eda(df: pd.DataFrame):
    df_sample = df.sample(min(len(df), SAMPLE_SIZE), random_state=42)

    return {
        "profile": _profile(df_sample),
        "score_data": _quality(df_sample),
        "mode": _mode(df_sample),
        "chart": _chart(df_sample)
    }

def _profile(df: pd.DataFrame) -> list[dict]:
    out = []

    for col in df.columns:
        s = df[col]
        dtype = _col_type(s)

        prof = {
            "name": col,
            "type": dtype,
            "missing": round(s.isna().mean()*100,1),
            "unique": int(s.nunique()),
            "sample": [str(v) for v in s.dropna().head(3).tolist()],
        }

        if dtype == "numeric":
            prof.update({
                "min":  _safe_num(s.min()),
                "max":  _safe_num(s.max()),
                "mean": _safe_num(s.mean()),
                "std":  _safe_num(s.std()),
            })

        out.append(prof)

    return out


def _quality(df):
    score = 100
    issues = []

    for c in df.columns:
        miss = df[c].isna().mean()

        if miss > 0.30:
            score -= 15
            issues.append(f"{c}: high missing ({miss:.0%})")
        elif miss > 0.10:
            score -= 5

    dup = df.duplicated().mean()

    if dup > 0.05:
        score -= 10
        issues.append("High duplicate rows")

    if len(df) < 50:
        score -= 10
        issues.append("Small dataset")

    return max(score, 10), issues


def _mode(df):
    cols = " ".join(df.columns).lower()

    if "customer" in cols and "date" in cols:
        return "churn"

    if any(k in cols for k in ["sales","revenue","amount"]):
        return "revenue"

    return "general"


def _chart(df):
    try:
        sales = _find_col(df, ["sales","revenue","amount","price"])
        prod  = _find_col(df, ["product","category","item"])
        date  = _find_col(df, ["date","time"])

        # ── BAR CHART ──
        if sales and prod:
            g = df.groupby(prod)[sales].sum().nlargest(10)
            return {
                "type":"bar",
                "data":[{"label":str(i),"value":_safe_num(v)} for i,v in g.items()]
            }

        # ── LINE CHART (FIXED) ──
        if sales and date:
            tmp = df.copy()
            tmp["__date"] = pd.to_datetime(tmp[date], errors="coerce").dt.date

            g = tmp.groupby("__date")[sales].sum().dropna().head(50)

            return {
                "type":"line",
                "data":[{"label":str(i),"value":_safe_num(v)} for i,v in g.items()]
            }

        # ── HISTOGRAM ──
        num = df.select_dtypes(include=np.number).columns

        if len(num):
            col = num[0]
            vals = df[col].dropna()

            if len(vals) == 0:
                return {"type":None,"data":[]}

            hist, edges = np.histogram(vals, bins=10)

            return {
                "type":"histogram",
                "data":[
                    {"label":f"{edges[i]:.1f}-{edges[i+1]:.1f}","value":int(hist[i])}
                    for i in range(len(hist))
                ]
            }

    except Exception as e:
        logger.warning(f"Chart failed: {e}")

    return {"type":None,"data":[]}


# ───────── STORAGE (MOCK FOR NOW) ─────────

async def upload_to_storage(content: bytes, filename: str) -> str:
    unique_id = uuid.uuid4().hex[:8]
    return f"storage://dataagentx/{unique_id}_{filename}"


# ───────── ENDPOINT ─────────

@router.post("/")
async def upload_file(file: UploadFile = File(...)):

    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(400, "CSV only")

    content = await file.read()

    if len(content) > MAX_SIZE_BYTES:
        raise HTTPException(400, "File too large")

    try:
        df = _read_csv_safe(content)
    except:
        raise HTTPException(400, "Invalid CSV format")

    if len(df) < MIN_ROWS:
        raise HTTPException(400, "Too few rows")

    # 💀 LIMIT COLUMNS
    if df.shape[1] > MAX_COLUMNS:
        df = df.iloc[:, :MAX_COLUMNS]

    # Upload file (mock)
    file_url = await upload_to_storage(content, file.filename)

    # Run EDA async
    try:
        eda_results = await asyncio.to_thread(_run_eda, df)
        score, issues = eda_results["score_data"]
    except Exception as e:
        logger.exception("EDA failed")
        raise HTTPException(500, str(e))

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
        "ready": score >= 40
    }
