from __future__ import annotations

import logging
import secrets
import string
from typing import Any
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.auth import get_current_user_id, require_admin
from app.core.supabase import get_supabase_admin

logger = logging.getLogger("dataagentx.referrals")

router = APIRouter()


# ============================================================
# CONSTANTS
# ============================================================

DEFAULT_COMMISSION_PERCENTAGE = 30.00
DEFAULT_COMMISSION_DURATION_MONTHS = 12


# ============================================================
# REQUEST MODELS
# ============================================================

class ValidateReferralRequest(BaseModel):
    referral_code: str


class AttributeReferralRequest(BaseModel):
    referral_code: str


class CreatePartnerRequest(BaseModel):
    name: str
    email: str
    referral_code: str | None = None
    commission_percentage: float = DEFAULT_COMMISSION_PERCENTAGE
    commission_duration_months: int = DEFAULT_COMMISSION_DURATION_MONTHS


class UpdatePartnerStatusRequest(BaseModel):
    status: str


# ============================================================
# HELPERS
# ============================================================

def _clean_referral_code(code: str) -> str:
    """
    Normalize referral codes before looking them up.
    """

    code = code.strip().upper()

    if not code:
        raise HTTPException(
            status_code=400,
            detail="Referral code is required",
        )

    if len(code) > 50:
        raise HTTPException(
            status_code=400,
            detail="Invalid referral code",
        )

    return code


def _generate_referral_code(length: int = 8) -> str:
    """
    Generate a short random referral code.

    Example:
        DA7K3P9Q
    """

    alphabet = string.ascii_uppercase + string.digits

    return "".join(
        secrets.choice(alphabet)
        for _ in range(length)
    )


def _find_partner_by_code(
    referral_code: str,
) -> dict[str, Any] | None:

    sb = get_supabase_admin()

    result = (
        sb
        .table("partners")
        .select("*")
        .ilike("referral_code", referral_code)
        .eq("status", "active")
        .limit(1)
        .execute()
    )

    rows = result.data or []

    return rows[0] if rows else None


# ============================================================
# PUBLIC — VALIDATE REFERRAL CODE
# ============================================================

@router.post("/validate")
async def validate_referral(
    request: ValidateReferralRequest,
):
    """
    Validate a referral code.

    This endpoint does NOT create a referral.

    It is safe for the frontend to call when somebody
    lands on:

        /?ref=ABC123
    """

    referral_code = _clean_referral_code(
        request.referral_code
    )

    partner = _find_partner_by_code(
        referral_code
    )

    if not partner:
        return {
            "valid": False,
            "referral_code": referral_code,
        }

    return {
        "valid": True,
        "referral_code": partner["referral_code"],
    }


# ============================================================
# AUTHENTICATED USER — ATTRIBUTE REFERRAL
# ============================================================

@router.post("/attribute")
async def attribute_referral(
    request: AttributeReferralRequest,
    user_id: str = Depends(get_current_user_id),
):
    """
    Permanently attribute the authenticated user
    to a partner.

    FIRST-TOUCH RULE:
    If this user already has a referral, we NEVER
    replace it with another partner.
    """

    referral_code = _clean_referral_code(
        request.referral_code
    )

    sb = get_supabase_admin()

    # --------------------------------------------------------
    # Check whether this customer already has a referral.
    # --------------------------------------------------------

    existing = (
        sb
        .table("referrals")
        .select("*")
        .eq("referred_user_id", user_id)
        .limit(1)
        .execute()
    )

    existing_rows = existing.data or []

    if existing_rows:
        referral = existing_rows[0]

        return {
            "success": True,
            "already_attributed": True,
            "referral": referral,
        }

    # --------------------------------------------------------
    # Find active partner.
    # --------------------------------------------------------

    partner = _find_partner_by_code(
        referral_code
    )

    if not partner:
        raise HTTPException(
            status_code=404,
            detail="Invalid or inactive referral code",
        )

    # --------------------------------------------------------
    # Create permanent first-touch attribution.
    # --------------------------------------------------------

    referral_data = {
        "partner_id": partner["id"],
        "referred_user_id": user_id,
        "referral_code": partner["referral_code"],
        "first_touch_at": datetime.now(timezone.utc).isoformat(),
        "status": "attributed",
    }

    try:
        result = (
            sb
            .table("referrals")
            .insert(referral_data)
            .execute()
        )

        rows = result.data or []

        if not rows:
            raise HTTPException(
                status_code=500,
                detail="Failed to create referral",
            )

        referral = rows[0]

        logger.info(
            "Referral attributed: user=%s partner=%s code=%s",
            user_id,
            partner["id"],
            partner["referral_code"],
        )

        return {
            "success": True,
            "already_attributed": False,
            "referral": referral,
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Failed to attribute referral: %s",
            exc,
        )

        # ----------------------------------------------------
        # Race-condition protection:
        # If another request created the referral first,
        # return the existing attribution instead of
        # creating a duplicate.
        # ----------------------------------------------------

        existing_after_error = (
            sb
            .table("referrals")
            .select("*")
            .eq("referred_user_id", user_id)
            .limit(1)
            .execute()
        )

        rows_after_error = (
            existing_after_error.data or []
        )

        if rows_after_error:
            return {
                "success": True,
                "already_attributed": True,
                "referral": rows_after_error[0],
            }

        raise HTTPException(
            status_code=500,
            detail="Failed to attribute referral",
        )


# ============================================================
# ADMIN — CREATE PARTNER
# ============================================================

@router.post("/admin/partners")
async def create_partner(
    request: CreatePartnerRequest,
    admin=Depends(require_admin),
):
    """
    Create a partner.

    Only authenticated admins can call this endpoint.
    """

    sb = get_supabase_admin()

    name = request.name.strip()
    email = str(request.email).strip().lower()

    if not name:
        raise HTTPException(
            status_code=400,
            detail="Partner name is required",
        )

    if not email:
        raise HTTPException(
            status_code=400,
            detail="Partner email is required",
        )

    if not (
        0 <= request.commission_percentage <= 100
    ):
        raise HTTPException(
            status_code=400,
            detail="Commission percentage must be between 0 and 100",
        )

    if request.commission_duration_months <= 0:
        raise HTTPException(
            status_code=400,
            detail="Commission duration must be greater than 0",
        )

    # --------------------------------------------------------
    # Generate referral code if admin didn't provide one.
    # --------------------------------------------------------

    if request.referral_code:
        referral_code = _clean_referral_code(
            request.referral_code
        )
    else:
        # Ensure generated code isn't already used.
        for _ in range(10):
            candidate = _generate_referral_code()

            existing_code = (
                sb
                .table("partners")
                .select("id")
                .ilike("referral_code", candidate)
                .limit(1)
                .execute()
            )

            if not existing_code.data:
                referral_code = candidate
                break
        else:
            raise HTTPException(
                status_code=500,
                detail="Unable to generate unique referral code",
            )

    # --------------------------------------------------------
    # Check code uniqueness.
    # --------------------------------------------------------

    existing = (
        sb
        .table("partners")
        .select("id")
        .ilike("referral_code", referral_code)
        .limit(1)
        .execute()
    )

    if existing.data:
        raise HTTPException(
            status_code=409,
            detail="Referral code already exists",
        )

    # --------------------------------------------------------
    # Create partner.
    # --------------------------------------------------------

    partner_data = {
        "name": name,
        "email": email,
        "referral_code": referral_code,
        "commission_percentage": request.commission_percentage,
        "commission_duration_months": request.commission_duration_months,
        "status": "active",
    }

    try:
        result = (
            sb
            .table("partners")
            .insert(partner_data)
            .execute()
        )

        rows = result.data or []

        if not rows:
            raise HTTPException(
                status_code=500,
                detail="Failed to create partner",
            )

        partner = rows[0]

        logger.info(
            "Partner created: id=%s code=%s by_admin=%s",
            partner["id"],
            referral_code,
            admin["id"],
        )

        return {
            "success": True,
            "partner": partner,
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Partner creation failed: %s",
            exc,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to create partner",
        )


# ============================================================
# ADMIN — LIST PARTNERS
# ============================================================

@router.get("/admin/partners")
async def list_partners(
    admin=Depends(require_admin),
):
    """
    Return all partners.

    Admin only.
    """

    sb = get_supabase_admin()

    result = (
        sb
        .table("partners")
        .select("*")
        .order("created_at", desc=True)
        .execute()
    )

    return {
        "success": True,
        "partners": result.data or [],
    }


# ============================================================
# ADMIN — UPDATE PARTNER STATUS
# ============================================================

@router.patch("/admin/partners/{partner_id}/status")
async def update_partner_status(
    partner_id: str,
    request: UpdatePartnerStatusRequest,
    admin=Depends(require_admin),
):
    """
    Activate or deactivate a referral partner.

    Admin only.

    Historical referrals and commissions are preserved.
    Deactivating a partner prevents new referral attribution
    because active referral-code lookup only accepts active partners.
    """

    status = request.status.strip().lower()

    if status not in {"active", "inactive"}:
        raise HTTPException(
            status_code=400,
            detail="Status must be either active or inactive",
        )

    sb = get_supabase_admin()

    try:
        existing = (
            sb
            .table("partners")
            .select("*")
            .eq("id", partner_id)
            .limit(1)
            .execute()
        )

        rows = existing.data or []

        if not rows:
            raise HTTPException(
                status_code=404,
                detail="Partner not found",
            )

        result = (
            sb
            .table("partners")
            .update({
                "status": status,
            })
            .eq("id", partner_id)
            .execute()
        )

        updated_rows = result.data or []

        if not updated_rows:
            raise HTTPException(
                status_code=500,
                detail="Failed to update partner status",
            )

        partner = updated_rows[0]

        logger.info(
            "Partner status updated: id=%s status=%s by_admin=%s",
            partner_id,
            status,
            admin["id"],
        )

        return {
            "success": True,
            "partner": partner,
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Partner status update failed: %s",
            exc,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to update partner status",
        )


# ============================================================
# ADMIN — LIST REFERRALS
# ============================================================

@router.get("/admin/referrals")
async def list_referrals(
    admin=Depends(require_admin),
):
    """
    Return referral records.

    Admin only.
    """

    sb = get_supabase_admin()

    result = (
        sb
        .table("referrals")
        .select("*")
        .order("created_at", desc=True)
        .execute()
    )

    return {
        "success": True,
        "referrals": result.data or [],
    }


# ============================================================
# ADMIN — LIST COMMISSIONS
# ============================================================

@router.get("/admin/commissions")
async def list_commissions(
    admin=Depends(require_admin),
):
    """
    Return commission records.

    Admin only.
    """

    sb = get_supabase_admin()

    result = (
        sb
        .table("commissions")
        .select("*")
        .order("created_at", desc=True)
        .execute()
    )

    return {
        "success": True,
        "commissions": result.data or [],
    }