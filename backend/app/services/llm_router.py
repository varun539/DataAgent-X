import logging
import os
from typing import Literal

from openai import AsyncOpenAI

logger = logging.getLogger("dataagentx.llm_router")

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
GROQ_BASE_URL = "https://api.groq.com/openai/v1"

TaskType = Literal[
    "summary",
    "recommendations",
    "copilot_chat",
    "impact",
    "winback_copy",
]


def _provider_chain(task: TaskType, plan: str) -> list[dict]:
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()

    gemini_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
    groq_model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
    openai_model = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()

    providers = {
        "gemini": {
            "name": "gemini",
            "api_key": gemini_key,
            "base_url": GEMINI_BASE_URL,
            "model": gemini_model,
        },
        "groq": {
            "name": "groq",
            "api_key": groq_key,
            "base_url": GROQ_BASE_URL,
            "model": groq_model,
        },
        "openai": {
            "name": "openai",
            "api_key": openai_key,
            "base_url": None,
            "model": openai_model,
        },
    }

    if task == "winback_copy" and plan.lower() == "pro":
        order = ["openai", "gemini", "groq"]
    else:
        order = ["gemini", "groq", "openai"]

    return [providers[name] for name in order if providers[name]["api_key"]]


async def complete_chat(
    messages: list[dict[str, str]],
    *,
    task: TaskType = "copilot_chat",
    plan: str = "starter",
    temperature: float = 0.3,
    max_tokens: int = 500,
    timeout: float = 20.0,
) -> tuple[str | None, str]:
    chain = _provider_chain(task=task, plan=plan)
    if not chain:
        logger.warning("No LLM API keys configured for task=%s", task)
        return None, "fallback"

    for p in chain:
        try:
            kwargs = {"api_key": p["api_key"], "timeout": timeout}
            if p["base_url"]:
                kwargs["base_url"] = p["base_url"]

            async with AsyncOpenAI(**kwargs) as client:
                res = await client.chat.completions.create(
                    model=p["model"],
                    messages=messages,
                    temperature=temperature,
                    max_tokens=max_tokens,
                )
                content = (res.choices[0].message.content or "").strip()
                if content:
                    logger.info(
                        "LLM ok | task=%s plan=%s provider=%s model=%s",
                        task,
                        plan,
                        p["name"],
                        p["model"],
                    )
                    return content, p["name"]
        except Exception as exc:
            logger.warning(
                "LLM failed | task=%s provider=%s model=%s err=%s",
                task,
                p["name"],
                p["model"],
                type(exc).__name__,
            )

    return None, "fallback"
