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


class ConnectPartnerAccountRequest(BaseModel):
    user_id: str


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


def _get_partner_for_user(
    user_id: str,
) -> dict[str, Any]:
    """
    Find the partner account belonging to the authenticated
    Supabase user.

    IMPORTANT:
    The user_id comes from the verified Supabase access token.
    It is never accepted from the frontend request body.
    """

    sb = get_supabase_admin()

    result = (
        sb
        .table("partners")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )

    rows = result.data or []

    if not rows:
        raise HTTPException(
            status_code=404,
            detail="Partner account not found",
        )

    partner = rows[0]

    if partner.get("status") != "active":
        raise HTTPException(
            status_code=403,
            detail="Partner account is inactive",
        )

    return partner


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
# PARTNER PORTAL — GET CURRENT PARTNER
# ============================================================

@router.get("/partner/me")
async def get_partner_me(
    user_id: str = Depends(get_current_user_id),
):
    """
    Return the partner account belonging to the
    authenticated Supabase user.

    The frontend does NOT provide partner_id.
    """

    try:
        partner = _get_partner_for_user(user_id)

        referral_link = (
            f"https://www.dataagentx.app/?ref="
            f"{partner['referral_code']}"
        )

        return {
            "success": True,
            "partner": partner,
            "referral_link": referral_link,
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Failed to load partner account: %s",
            exc,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to load partner account",
        )


# ============================================================
# PARTNER PORTAL — LIST REFERRALS
# ============================================================

@router.get("/partner/referrals")
async def get_partner_referrals(
    user_id: str = Depends(get_current_user_id),
):
    """
    Return referrals belonging ONLY to the authenticated
    partner.
    """

    try:
        partner = _get_partner_for_user(user_id)

        sb = get_supabase_admin()

        result = (
            sb
            .table("referrals")
            .select("*")
            .eq("partner_id", partner["id"])
            .order("created_at", desc=True)
            .execute()
        )

        referrals = result.data or []

        return {
            "success": True,
            "referrals": referrals,
            "count": len(referrals),
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Failed to load partner referrals: %s",
            exc,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to load partner referrals",
        )


# ============================================================
# PARTNER PORTAL — LIST COMMISSIONS
# ============================================================

@router.get("/partner/commissions")
async def get_partner_commissions(
    user_id: str = Depends(get_current_user_id),
):
    """
    Return commissions belonging ONLY to the authenticated
    partner.
    """

    try:
        partner = _get_partner_for_user(user_id)

        sb = get_supabase_admin()

        result = (
            sb
            .table("commissions")
            .select("*")
            .eq("partner_id", partner["id"])
            .order("earned_at", desc=True)
            .execute()
        )

        commissions = result.data or []

        # ----------------------------------------------------
        # Calculate totals.
        #
        # commissions.amount = customer payment amount.
        # commission_percentage = partner's commission rate.
        # ----------------------------------------------------

        total_pending = round(
            sum(
                float(c.get("amount") or 0)
                * float(c.get("commission_percentage") or 0)
                / 100
                for c in commissions
                if c.get("status") == "pending"
            ),
            2,
        )

        total_paid = round(
            sum(
                float(c.get("amount") or 0)
                * float(c.get("commission_percentage") or 0)
                / 100
                for c in commissions
                if c.get("status") == "paid"
            ),
            2,
        )

        total_reversed = round(
            sum(
                float(c.get("amount") or 0)
                * float(c.get("commission_percentage") or 0)
                / 100
                for c in commissions
                if c.get("status") == "reversed"
            ),
            2,
        )

        return {
            "success": True,
            "commissions": commissions,
            "count": len(commissions),
            "totals": {
                "pending": total_pending,
                "paid": total_paid,
                "reversed": total_reversed,
            },
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Failed to load partner commissions: %s",
            exc,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to load partner commissions",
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
    because active referral-code lookup only accepts active
    partners.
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
# ADMIN — CONNECT PARTNER ACCOUNT
# ============================================================

@router.post("/admin/partners/{partner_id}/connect")
async def connect_partner_account(
    partner_id: str,
    request: ConnectPartnerAccountRequest,
    admin=Depends(require_admin),
):
    """
    Connect a Supabase Auth user to a referral partner.

    Security rules:
    - Admin only.
    - The Supabase user must exist.
    - The user's email must match the partner email.
    - A Supabase user cannot belong to another partner.
    - An already-connected partner cannot be silently reassigned.
    """

    sb = get_supabase_admin()

    user_id = request.user_id.strip()

    if not user_id:
        raise HTTPException(
            status_code=400,
            detail="User ID is required",
        )

    try:
        # --------------------------------------------------------
        # Find partner.
        # --------------------------------------------------------

        partner_result = (
            sb
            .table("partners")
            .select("*")
            .eq("id", partner_id)
            .limit(1)
            .execute()
        )

        partner_rows = partner_result.data or []

        if not partner_rows:
            raise HTTPException(
                status_code=404,
                detail="Partner not found",
            )

        partner = partner_rows[0]

        # --------------------------------------------------------
        # Prevent silently replacing an existing connection.
        # --------------------------------------------------------

        existing_partner_user_id = partner.get("user_id")

        if existing_partner_user_id:
            if existing_partner_user_id == user_id:
                return {
                    "success": True,
                    "already_connected": True,
                    "partner": partner,
                }

            raise HTTPException(
                status_code=409,
                detail="This partner is already connected to another account",
            )

        # --------------------------------------------------------
        # Verify Supabase Auth user exists.
        # --------------------------------------------------------

        try:
            auth_user_response = sb.auth.admin.get_user_by_id(user_id)
        except Exception as exc:
            logger.exception(
                "Failed to find Supabase Auth user: %s",
                exc,
            )

            raise HTTPException(
                status_code=404,
                detail="Supabase user not found",
            )

        auth_user = getattr(auth_user_response, "user", None)

        if not auth_user:
            raise HTTPException(
                status_code=404,
                detail="Supabase user not found",
            )

        auth_user_email = (
            getattr(auth_user, "email", None) or ""
        ).strip().lower()

        partner_email = (
            str(partner.get("email") or "")
            .strip()
            .lower()
        )

        # --------------------------------------------------------
        # Email must match the partner record.
        # --------------------------------------------------------

        if not auth_user_email:
            raise HTTPException(
                status_code=400,
                detail="Supabase user does not have an email address",
            )

        if auth_user_email != partner_email:
            raise HTTPException(
                status_code=400,
                detail="Supabase user email does not match the partner email",
            )

        # --------------------------------------------------------
        # Make sure this user isn't already another partner.
        # --------------------------------------------------------

        existing_connection = (
            sb
            .table("partners")
            .select("*")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )

        existing_connection_rows = existing_connection.data or []

        if existing_connection_rows:
            existing = existing_connection_rows[0]

            if existing["id"] != partner_id:
                raise HTTPException(
                    status_code=409,
                    detail="This Supabase user is already connected to another partner",
                )

        # --------------------------------------------------------
        # Connect account.
        # --------------------------------------------------------

        result = (
            sb
            .table("partners")
            .update({
                "user_id": user_id,
            })
            .eq("id", partner_id)
            .execute()
        )

        updated_rows = result.data or []

        if not updated_rows:
            raise HTTPException(
                status_code=500,
                detail="Failed to connect partner account",
            )

        updated_partner = updated_rows[0]

        logger.info(
            "Partner account connected: partner=%s user=%s email=%s by_admin=%s",
            partner_id,
            user_id,
            auth_user_email,
            admin["id"],
        )

        return {
            "success": True,
            "already_connected": False,
            "partner": updated_partner,
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Partner account connection failed: %s",
            exc,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to connect partner account",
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