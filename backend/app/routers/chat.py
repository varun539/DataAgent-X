import logging
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.core.auth import get_current_user_id
from app.core.supabase import get_supabase_admin
from app.routers.billing import check_usage_limit
from app.services.agent import chat_with_data
from app.core.rate_limit import limiter

logger = logging.getLogger("dataagentx.chat")
router = APIRouter()


# ───────── SCHEMA ─────────

class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=800)
    context: dict[str, Any] = Field(default_factory=dict)
    history: list[dict[str, str]] = Field(default_factory=list)
    report_id: str | None = Field(default=None, min_length=1, max_length=200)
    turn_id: str | None = Field(default=None, min_length=1, max_length=100)

    @field_validator("context")
    @classmethod
    def validate_context_size(cls, value: dict[str, Any]) -> dict[str, Any]:
        import json
        if len(json.dumps(value, default=str, separators=(",", ":"))) > 40_000:
            raise ValueError("Context payload is too large.")
        return value

    @field_validator("history")
    @classmethod
    def validate_history(cls, value: list[dict[str, str]]) -> list[dict[str, str]]:
        import json

        if len(value) > 12:
            raise ValueError("Chat history is too long.")

        cleaned: list[dict[str, str]] = []
        for item in value:
            role = str(item.get("role", "")).strip()
            content = str(item.get("content", ""))

            if role not in {"user", "assistant"}:
                raise ValueError("Invalid chat history role.")

            if len(content) > 2_000:
                raise ValueError("A chat history message is too long.")

            cleaned.append({
                "role": role,
                "content": content,
            })

        if len(json.dumps(cleaned, separators=(",", ":"))) > 20_000:
            raise ValueError("Chat history payload is too large.")

        return cleaned


class ChatResponse(BaseModel):
    response: str
    source: str = "ai"
    report_id: str | None = None
    turn_id: str | None = None


class SavedToPdfRequest(BaseModel):
    saved_to_pdf: bool


# ───────── ACCESS CONTROL ─────────

def _require_chat_access(user_id: str) -> dict[str, Any]:
    """
    Verify that the authenticated user is allowed to use the AI Copilot.

    Important:
    - Trial expiration is a complete product lock.
    - Starter/Pro users can still use chat even if their analysis quota
      has been exhausted.
    - Billing lookup failures fail closed.
    """
    access = check_usage_limit(user_id)

    if access.get("trial_expired") is True:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "trial_expired",
                "message": (
                    "Your free trial has ended. "
                    "Choose a paid plan to continue using AI Copilot."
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


def _require_owned_report(user_id: str, report_id: str) -> None:
    """Validate report ownership before any conversation read or write."""
    try:
        result = (
            get_supabase_admin()
            .table("reports")
            .select("id")
            .eq("id", report_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
    except Exception:
        logger.exception("Failed to verify report ownership for user=%s", user_id)
        raise HTTPException(status_code=500, detail="Unable to verify report access.")

    if not result.data:
        raise HTTPException(status_code=404, detail="Report not found")


def _parse_turn_id(value: str | None) -> str:
    if not value:
        return str(uuid.uuid4())
    try:
        return str(uuid.UUID(value))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid turn ID.") from exc


def _persist_chat_turn(
    user_id: str,
    report_id: str,
    turn_id: str,
    question: str,
    answer: str,
) -> None:
    get_supabase_admin().table("copilot_messages").upsert(
        [
        {
            "report_id": report_id,
            "user_id": user_id,
            "turn_id": turn_id,
            "role": "user",
            "content": question,
        },
        {
            "report_id": report_id,
            "user_id": user_id,
            "turn_id": turn_id,
            "role": "assistant",
            "content": answer,
        },
        ],
        on_conflict="user_id,report_id,turn_id,role",
        ignore_duplicates=True,
    ).execute()


# ───────── ENDPOINT ─────────

@router.post("/", response_model=ChatResponse, response_model_exclude_none=True)
@limiter.limit("15/minute")
def chat(
    request: Request,
    data: ChatRequest,
    current_user_id: str = Depends(get_current_user_id),
):
    """
    AI Business Copilot endpoint.

    The authenticated Supabase user is the source of identity.
    The client cannot bypass the product lock by calling this endpoint
    directly.
    """
    try:
        _require_chat_access(current_user_id)
        turn_id = None
        if data.report_id:
            _require_owned_report(current_user_id, data.report_id)
            turn_id = _parse_turn_id(data.turn_id)

        schema_profile = data.context.get("schema_profile", [])
        metrics = data.context.get("metrics", {})
        insights = data.context.get("insights", "")

        # Keep this endpoint synchronous because chat_with_data() is
        # currently a synchronous service function.
        response_text = chat_with_data(
            message=data.message,
            chat_history=data.history,
            schema_profile=schema_profile,
            metrics=metrics,
            insights=insights,
        )

        if data.report_id and turn_id:
            try:
                _persist_chat_turn(
                    current_user_id,
                    data.report_id,
                    turn_id,
                    data.message,
                    response_text,
                )
            except Exception:
                logger.exception(
                    "Failed to persist Copilot turn for user=%s report=%s",
                    current_user_id,
                    data.report_id,
                )
                raise HTTPException(
                    status_code=500,
                    detail="Unable to save Copilot conversation.",
                )

        return ChatResponse(
            response=response_text,
            source="ai",
            report_id=data.report_id,
            turn_id=turn_id,
        )

    except HTTPException:
        raise

    except Exception:
        logger.exception(
            "Chat router failed for authenticated user=%s",
            current_user_id,
        )
        raise HTTPException(
            status_code=500,
            detail="Failed to process chat request.",
        )


@router.get("/history/{report_id}")
def chat_history(
    report_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    _require_chat_access(current_user_id)
    _require_owned_report(current_user_id, report_id)

    try:
        response = (
            get_supabase_admin()
            .table("copilot_messages")
            .select("id, report_id, turn_id, role, content, created_at, saved_to_pdf")
            .eq("report_id", report_id)
            .eq("user_id", current_user_id)
            .order("created_at")
            .order("id")
            .execute()
        )
        return {"messages": response.data or []}
    except Exception:
        logger.exception(
            "Failed to load Copilot history for user=%s report=%s",
            current_user_id,
            report_id,
        )
        raise HTTPException(status_code=500, detail="Unable to load Copilot history.")


@router.patch("/messages/{turn_id}/pdf")
def update_saved_to_pdf(
    turn_id: str,
    data: SavedToPdfRequest,
    current_user_id: str = Depends(get_current_user_id),
):
    _require_chat_access(current_user_id)
    parsed_turn_id = _parse_turn_id(turn_id)

    try:
        messages = (
            get_supabase_admin()
            .table("copilot_messages")
            .select("report_id")
            .eq("turn_id", parsed_turn_id)
            .eq("user_id", current_user_id)
            .eq("role", "assistant")
            .limit(1)
            .execute()
        )
        if not messages.data:
            raise HTTPException(status_code=404, detail="Conversation turn not found")

        report_id = str(messages.data[0]["report_id"])
        _require_owned_report(current_user_id, report_id)
        get_supabase_admin().table("copilot_messages").update(
            {"saved_to_pdf": data.saved_to_pdf}
        ).eq(
            "turn_id", parsed_turn_id
        ).eq(
            "user_id", current_user_id
        ).eq(
            "role", "assistant"
        ).execute()

        return {
            "turn_id": parsed_turn_id,
            "report_id": report_id,
            "saved_to_pdf": data.saved_to_pdf,
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Failed to update Copilot PDF flag for user=%s turn=%s",
            current_user_id,
            parsed_turn_id,
        )
        raise HTTPException(status_code=500, detail="Unable to update PDF selection.")
