from __future__ import annotations
import logging, os, json, asyncio

logger = logging.getLogger("dataagentx.agent")


# ───────── PROMPT BUILDER ─────────
def _build_system_prompt(schema_profile=None, metrics=None, insights=None):

    base = (
        

        "You analyze Shopify business intelligence data including:\n"
        "- revenue trends\n"
        "- customer retention\n"
        "- churn risks\n"
        "- repeat customer behavior\n"
        "- forecasting\n"
        "- growth opportunities\n\n"

        "RULES:\n"
        "- Answer ONLY using provided business context.\n"
        "- Never invent fake metrics.\n"
        "- Reference actual KPIs when possible.\n"
        "- Explain reasoning clearly.\n"
        "- Prioritize actionable business recommendations.\n"
        "- Be concise but insightful.\n"
        "- Speak like a senior ecommerce consultant.\n"
        "- Avoid generic AI advice.\n\n"
        )

    parts = []

    if schema_profile:
        safe = json.dumps(schema_profile, default=str)[:1200]
        parts.append(f"DATA:\n{safe}")

    if metrics:
        safe = json.dumps(metrics, default=str)[:800]
        parts.append(f"METRICS:\n{safe}")

    if insights:
        parts.append(f"INSIGHTS:\n{str(insights)[:500]}")

    if not parts:
        parts.append("No dataset loaded.")

    return base + "\n\n".join(parts)


# ───────── VALIDATION ─────────
def _valid(text: str):
    return bool(text and len(text) > 10)


# ───────── FALLBACK ─────────
def _fallback(message: str):
    return (
        "Based on your data, focus on key drivers affecting performance. "
        "Review top features and recent trends, and test small improvements."
    )


# ───────── ASYNC CORE ─────────
async def _chat_async(message, chat_history, schema_profile, metrics, insights):

    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        return _fallback(message)

    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI(api_key=key)

        system_prompt = _build_system_prompt(schema_profile, metrics, insights)

        messages = [{"role": "system", "content": system_prompt}]

        if chat_history:
            messages.extend(chat_history[-5:])  # 💀 safer limit

        messages.append({"role": "user", "content": message})

        res = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=messages,
            temperature=0.2,
            max_tokens=400
        )

        text = res.choices[0].message.content.strip()

        return text if _valid(text) else _fallback(message)

    except Exception as e:
        logger.error(f"Chat failed: {e}")
        return _fallback(message)


# ───────── PUBLIC SAFE FUNCTION (IMPORTANT 💀) ─────────
def chat_with_data(message, chat_history=None, schema_profile=None, metrics=None, insights=None):
    """
    SAFE wrapper → works in FastAPI without async bugs
    """
    try:
        return asyncio.run(
            _chat_async(message, chat_history, schema_profile, metrics, insights)
        )
    except RuntimeError:
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(
            _chat_async(message, chat_history, schema_profile, metrics, insights)
        )
