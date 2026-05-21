from __future__ import annotations
import logging
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.agent import chat_with_data 

logger = logging.getLogger("dataagentx.chat")
router = APIRouter()

# ───────── SCHEMA ─────────
class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=800)
    context: dict[str, Any] = {}
    history: list[dict[str, str]] = []

class ChatResponse(BaseModel):
    response: str
    source: str = "ai"

# ───────── ENDPOINT ─────────
# 🔥 FIX: Removed 'async' from the function definition!
@router.post("/", response_model=ChatResponse)
def chat(data: ChatRequest):
    try:
        schema_profile = data.context.get("schema_profile", [])
        metrics = data.context.get("metrics", {})
        insights = data.context.get("insights", "")

        # Now this will run safely in a separate thread without crashing FastAPI
        response_text = chat_with_data(
            message=data.message,
            chat_history=data.history,
            schema_profile=schema_profile,
            metrics=metrics,
            insights=insights
        )

        return ChatResponse(response=response_text, source="ai")

    except Exception as e:
        logger.error(f"Chat Router Failed: {e}")
        raise HTTPException(status_code=500, detail="Failed to process chat request.")
