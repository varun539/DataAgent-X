from __future__ import annotations

import logging
import os

from supabase import Client, create_client

logger = logging.getLogger("dataagentx.supabase")

_supabase_instance: Client | None = None


def get_supabase_admin() -> Client:
    """
    Singleton Supabase admin client.
    Backend-only service role access.
    """

    global _supabase_instance

    if _supabase_instance is not None:
        return _supabase_instance

    url = (
        os.getenv("SUPABASE_URL")
        or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    )

    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    if not url:
        raise RuntimeError(
            "Missing SUPABASE_URL"
        )

    if not key:
        raise RuntimeError(
            "Missing SUPABASE_SERVICE_ROLE_KEY"
        )

    try:

        _supabase_instance = create_client(
            url,
            key,
        )

        logger.info(
            "Supabase admin initialized"
        )

        return _supabase_instance

    except Exception as exc:

        logger.exception(
            "Supabase initialization failed"
        )

        raise RuntimeError(
            f"Supabase failed: {exc}"
        )