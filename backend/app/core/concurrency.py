"""
Concurrency and thread-safety guardrails for ML workloads on Oracle Ampere A1.
"""
from __future__ import annotations

import asyncio
import os

# Limit simultaneous heavy ML training jobs (each runs 5-fold CV across 7+ estimators)
MAX_CONCURRENT_ML_JOBS = int(os.getenv("MAX_CONCURRENT_ML_JOBS", "2"))

_ml_semaphore: asyncio.Semaphore | None = None


def get_ml_semaphore() -> asyncio.Semaphore:
    global _ml_semaphore
    if _ml_semaphore is None:
        _ml_semaphore = asyncio.Semaphore(MAX_CONCURRENT_ML_JOBS)
    return _ml_semaphore
