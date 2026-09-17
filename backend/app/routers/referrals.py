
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
    email: str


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
        # IMPORTANT:
        # commissions.amount already stores the COMMISSION amount,
        # not the customer's payment amount.
        #
        # Example:
        #   Customer pays $49
        #   Partner rate = 30%
        #   Stored commission.amount = $14.70
        #
        # Do not multiply amount by commission_percentage again.
        # ----------------------------------------------------

        def _sum_status(status: str) -> float:
            return round(
                sum(
                    float(c.get("amount") or 0)
                    for c in commissions
                    if c.get("status") == status
                ),
                2,
            )

        total_pending = _sum_status("pending")
        total_approved = _sum_status("approved")
        total_paid = _sum_status("paid")
        total_reversed = _sum_status("reversed")

        net_earned = round(
            total_pending
            + total_approved
            + total_paid
            - total_reversed,
            2,
        )

        return {
            "success": True,
            "commissions": commissions,
            "count": len(commissions),
            "totals": {
                "pending": total_pending,
                "approved": total_approved,
                "paid": total_paid,
                "reversed": total_reversed,
                "net": net_earned,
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
    Connect a Supabase Auth user to a referral partner by email.

    Security rules:
    - Admin only.
    - The partner must exist.
    - The Supabase user must exist.
    - The user's email must exactly match the partner email.
    - A Supabase user cannot belong to another partner.
    - An already-connected partner cannot be silently reassigned.
    """

    sb = get_supabase_admin()

    email = request.email.strip().lower()

    if not email:
        raise HTTPException(
            status_code=400,
            detail="Email is required",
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

        partner_email = (
            partner.get("email") or ""
        ).strip().lower()

        # --------------------------------------------------------
        # The supplied email must match the partner email.
        # --------------------------------------------------------

        if email != partner_email:
            raise HTTPException(
                status_code=400,
                detail="Email does not match the partner email",
            )

        # --------------------------------------------------------
        # Prevent silently replacing an existing connection.
        # --------------------------------------------------------

        existing_partner_user_id = partner.get("user_id")

        if existing_partner_user_id:
            return {
                "success": True,
                "already_connected": True,
                "partner": partner,
            }

        # --------------------------------------------------------
        # Find Supabase Auth user by email.
        # --------------------------------------------------------

        auth_user = None

        try:
            page = 1
            per_page = 1000

            while True:
                users_response = sb.auth.admin.list_users(
                    page=page,
                    per_page=per_page,
                )

                users = getattr(users_response, "users", None)

                if users is None:
                    users = []

                for user in users:
                    user_email = (
                        getattr(user, "email", None) or ""
                    ).strip().lower()

                    if user_email == email:
                        auth_user = user
                        break

                if auth_user:
                    break

                if len(users) < per_page:
                    break

                page += 1

        except Exception as exc:
            logger.exception(
                "Failed to search Supabase Auth users: %s",
                exc,
            )

            raise HTTPException(
                status_code=500,
                detail="Failed to search Supabase accounts",
            )

        if not auth_user:
            raise HTTPException(
                status_code=404,
                detail=(
                    "No DataAgent X account was found for this "
                    "partner email. Ask the partner to sign up "
                    "using this email first."
                ),
            )

        auth_user_id = getattr(auth_user, "id", None)

        if not auth_user_id:
            raise HTTPException(
                status_code=500,
                detail="Supabase account is missing a user ID",
            )

        # --------------------------------------------------------
        # Prevent one Auth account from belonging to another
        # partner.
        # --------------------------------------------------------

        existing_connection = (
            sb
            .table("partners")
            .select("*")
            .eq("user_id", auth_user_id)
            .limit(1)
            .execute()
        )

        existing_rows = existing_connection.data or []

        if existing_rows:
            existing_partner = existing_rows[0]

            if existing_partner.get("id") != partner_id:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "This DataAgent X account is already "
                        "connected to another partner"
                    ),
                )

        # --------------------------------------------------------
        # Connect account.
        # --------------------------------------------------------

        result = (
            sb
            .table("partners")
            .update({
                "user_id": auth_user_id,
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

        logger.info(
            "Admin %s connected partner %s to Auth user %s",
            admin,
            partner_id,
            auth_user_id,
        )

        return {
            "success": True,
            "already_connected": False,
            "partner": updated_rows[0],
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Failed to connect partner account: %s",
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