"""Private persistence for full churn-risk tracking records."""

from __future__ import annotations

import math
from typing import Any


TABLE_NAME = "risk_customer_tracking"
BATCH_SIZE = 500
READ_PAGE_SIZE = 1000


def _normalize_records(
    report_id: str,
    user_id: str,
    records: list[dict],
) -> list[dict]:
    """Normalize tracking data and deduplicate by customer ID."""
    by_customer: dict[str, dict] = {}

    for record in records or []:
        if not isinstance(record, dict):
            continue

        customer_id = str(
            record.get("id") or record.get("customer_id") or ""
        ).strip()

        if not customer_id or customer_id.lower() == "unknown":
            continue

        try:
            risk_score = float(
                record.get("score", record.get("risk_score", 0))
            )
        except (TypeError, ValueError):
            continue

        if not math.isfinite(risk_score):
            continue

        raw_days = record.get("inactive_days")
        try:
            inactive_days = int(raw_days) if raw_days is not None else None
        except (TypeError, ValueError, OverflowError):
            inactive_days = None

        by_customer[customer_id] = {
            "report_id": report_id,
            "user_id": user_id,
            "customer_id": customer_id,
            "risk_score": risk_score,
            "reason": (
                str(record["reason"])[:2000]
                if record.get("reason") is not None
                else None
            ),
            "inactive_days": inactive_days,
        }

    return list(by_customer.values())


def replace_risk_tracking(
    supabase: Any,
    report_id: str,
    user_id: str,
    records: list[dict],
) -> int:
    """Safely refresh a report snapshot; return the saved row count."""
    if not report_id or not user_id:
        raise ValueError("report_id and user_id are required")

    rows = _normalize_records(report_id, user_id, records)

    # Read existing IDs first. Do not delete anything before incoming batches
    # have been written successfully.
    existing_ids: set[str] = set()
    offset = 0

    while True:
        response = (
            supabase.table(TABLE_NAME)
            .select("customer_id")
            .eq("report_id", report_id)
            .eq("user_id", user_id)
            .range(offset, offset + READ_PAGE_SIZE - 1)
            .execute()
        )
        page = response.data or []
        existing_ids.update(
            str(row["customer_id"])
            for row in page
            if row.get("customer_id") is not None
        )

        if len(page) < READ_PAGE_SIZE:
            break
        offset += READ_PAGE_SIZE

    # Upsert is idempotent for this table's (report_id, customer_id) key.
    # If a batch fails, stale-row cleanup has not yet started.
    for offset in range(0, len(rows), BATCH_SIZE):
        supabase.table(TABLE_NAME).upsert(
            rows[offset : offset + BATCH_SIZE],
            on_conflict="report_id,customer_id",
        ).execute()

    new_ids = {row["customer_id"] for row in rows}
    stale_ids = sorted(existing_ids - new_ids)

    # Delete stale rows only after every upsert batch succeeds.
    for offset in range(0, len(stale_ids), BATCH_SIZE):
        supabase.table(TABLE_NAME).delete().eq(
            "report_id", report_id
        ).eq(
            "user_id", user_id
        ).in_(
            "customer_id", stale_ids[offset : offset + BATCH_SIZE]
        ).execute()

    return len(rows)

def load_risk_tracking(
    supabase: Any,
    report_id: str,
    user_id: str,
) -> list[dict]:
    """Load all tracking records for one report belonging to one user."""
    if not report_id or not user_id:
        return []

    rows: list[dict] = []
    offset = 0

    while True:
        response = (
            supabase.table(TABLE_NAME)
            .select("customer_id, risk_score, reason, inactive_days")
            .eq("report_id", report_id)
            .eq("user_id", user_id)
            .order("risk_score", desc=True)
            .range(offset, offset + READ_PAGE_SIZE - 1)
            .execute()
        )

        page = response.data or []
        rows.extend(page)

        if len(page) < READ_PAGE_SIZE:
            break

        offset += READ_PAGE_SIZE

    return [
        {
            "id": str(row["customer_id"]),
            "score": float(row["risk_score"]),
            "reason": row.get("reason") or "Declining purchase frequency",
            "inactive_days": row.get("inactive_days"),
        }
        for row in rows
        if row.get("customer_id") is not None
    ]
