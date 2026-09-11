from __future__ import annotations

import logging
import os
from typing import Any

from fastapi import Depends, HTTPException, Request
from supabase import Client, create_client

logger = logging.getLogger("dataagentx.auth")

_supabase_auth_client: Client | None = None


def _get_supabase_auth_client() -> Client:
    """
    Supabase client used only for validating authenticated users.

    IMPORTANT:
    This uses the service-role key on the backend.
    It must NEVER be exposed to the frontend.
    """

    global _supabase_auth_client

    if _supabase_auth_client is not None:
        return _supabase_auth_client

    url = (
        os.getenv("SUPABASE_URL")
        or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    )

    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    if not url:
        raise RuntimeError("Missing SUPABASE_URL")

    if not key:
        raise RuntimeError("Missing SUPABASE_SERVICE_ROLE_KEY")

    _supabase_auth_client = create_client(url, key)

    return _supabase_auth_client


def _extract_bearer_token(request: Request) -> str:
    """
    Extract the Supabase access token from:

        Authorization: Bearer <token>
    """

    authorization = request.headers.get("Authorization", "")

    if not authorization:
        raise HTTPException(
            status_code=401,
            detail="Authentication required",
        )

    parts = authorization.split(" ", 1)

    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Invalid Authorization header",
        )

    token = parts[1].strip()

    if not token:
        raise HTTPException(
            status_code=401,
            detail="Missing access token",
        )

    return token


async def get_current_user(
    request: Request,
) -> dict[str, Any]:
    """
    Validate the Supabase access token and return the authenticated user.

    The returned user object contains the actual Supabase Auth user,
    including the user's UUID.

    Never trust a user_id supplied by the frontend when this dependency
    can be used instead.
    """

    token = _extract_bearer_token(request)

    try:
        supabase = _get_supabase_auth_client()

        response = supabase.auth.get_user(token)

        user = response.user

        if user is None:
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired authentication token",
            )

        return {
            "id": str(user.id),
            "email": user.email,
            "user": user,
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.warning(
            "Supabase authentication failed: %s",
            exc,
        )

        raise HTTPException(
            status_code=401,
            detail="Invalid or expired authentication token",
        )


async def get_current_user_id(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> str:
    """
    Convenience dependency that returns only the authenticated user's UUID.
    """

    return current_user["id"]


async def require_admin(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """
    Require the authenticated user to exist in public.admin_users.

    Admin status is checked server-side using the Supabase database.
    """

    try:
        from app.core.supabase import get_supabase_admin

        supabase = get_supabase_admin()

        result = (
            supabase
            .table("admin_users")
            .select("user_id")
            .eq("user_id", current_user["id"])
            .limit(1)
            .execute()
        )

        if not result.data:
            raise HTTPException(
                status_code=403,
                detail="Admin access required",
            )

        return current_user

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Admin authorization check failed: %s",
            exc,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to verify admin access",
        )
        