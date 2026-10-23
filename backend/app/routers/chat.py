import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.core.auth import get_current_user_id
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


# ───────── ENDPOINT ─────────

@router.post("/", response_model=ChatResponse)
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

        return ChatResponse(
            response=response_text,
            source="ai",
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
