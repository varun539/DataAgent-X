import json
import logging
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.routers.chat import get_current_user_id
from app.services.llm_router import complete_chat

logger = logging.getLogger("dataagentx.winback")
router = APIRouter()


class WinbackDraftRequest(BaseModel):
    high_risk_count: int = Field(default=0, ge=0)
    churn_risk_pct: float = Field(default=0.0, ge=0.0, le=100.0)
    vip_count: int = Field(default=0, ge=0)
    aov: float = Field(default=0.0, ge=0.0)
    top_leak: str = Field(default="")
    sample_customers: list[str] = Field(default_factory=list)
    tone: str = Field(default="warm_urgent")


def _extract_json(raw: str) -> dict[str, Any]:
    cleaned = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence:
        cleaned = fence.group(1).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


@router.post("/draft")
async def draft_winback(
    payload: WinbackDraftRequest,
    current_user_id: str = Depends(get_current_user_id),
):
    sample_str = ", ".join(payload.sample_customers[:5]) if payload.sample_customers else "inactive repeat buyers"
    leak_line = payload.top_leak.strip() or "Weak repeat purchases"

    system_prompt = (
        "You are a senior ecommerce retention copywriter. "
        "Return ONLY valid JSON with these exact keys: "
        '"subject", "preview_text", "email_body", "sms_followup". '
        "Keep copy margin-safe (no steep discounts over 10%), crisp, human, and ready to send. "
        "Use {{first_name}} and {{store_name}} placeholders naturally."
    )

    user_prompt = (
        f"Draft a win-back email and a Day-3 SMS follow-up for an ecommerce store:\n"
        f"- High-risk customers: {payload.high_risk_count}\n"
        f"- Predicted churn risk: {payload.churn_risk_pct:.1f}%\n"
        f"- VIP customers: {payload.vip_count}\n"
        f"- Average order value: ${payload.aov:.2f}\n"
        f"- Top revenue leak: {leak_line}\n"
        f"- Sample cohort: {sample_str}\n"
        f"- Tone: {payload.tone}\n"
    )

    text, provider = await complete_chat(
        [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        task="winback_copy",
        plan="pro",
        temperature=0.5,
        max_tokens=650,
    )

    if not text:
        raise HTTPException(status_code=503, detail="AI provider unavailable. Please retry in a moment.")

    try:
        parsed = _extract_json(text)
    except Exception:
        logger.warning("Winback JSON parse fallback used | user=%s provider=%s", current_user_id, provider)
        parsed = {
            "subject": "We saved something special for you",
            "preview_text": "A quick note before your favorites sell out.",
            "email_body": text.strip(),
            "sms_followup": "Hi {{first_name}} — just checking in from {{store_name}}. Reply if we can help you restock your favorites!",
        }

    return {
        "subject": str(parsed.get("subject", "")).strip(),
        "preview_text": str(parsed.get("preview_text", "")).strip(),
        "email_body": str(parsed.get("email_body", "")).strip(),
        "sms_followup": str(parsed.get("sms_followup", "")).strip(),
        "provider": provider,
    }
