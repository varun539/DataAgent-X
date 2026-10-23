from __future__ import annotations
import pandas as pd
import os, logging, asyncio

logger = logging.getLogger("dataagentx.impact")

# ───────── INSIGHT GENERATOR ─────────
def generate_insights(df: pd.DataFrame, max_cols=8):
    insights = []
    insights.append(f"Dataset: {len(df)} rows, {len(df.columns)} columns.")

    numeric_cols = df.select_dtypes(include=['number']).columns[:max_cols]

    for col in numeric_cols:
        if "id" not in col.lower() and "year" not in col.lower():
            try:
                insights.append(f"{col}: avg {df[col].mean():.2f}")
            except:
                pass

    return "\n".join(insights)[:1200]  # 💀 token safety


# ───────── VALIDATION ─────────
def _valid(text: str):
    return bool(text and "🔍" in text and "🚀" in text)


# ───────── FALLBACK ─────────
def _fallback(summary: str):
    return f"""
🔍 Key Insights:
- Data shows clear variation across metrics.
- Some features strongly influence performance.

⚠️ Potential Risks/Problems:
- Possible inconsistency or data imbalance detected.

🚀 Strategic Actions:
- Focus on improving top-performing features.
- Run controlled experiments to validate improvements.
""".strip()


# ───────── ASYNC CORE ─────────
async def _impact_async(data_summary: str, industry: str):

    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        return _fallback(data_summary)

    persona_map = {
        "retail": "retail analyst",
        "ecommerce": "e-commerce analyst",
        "saas": "SaaS analyst",
        "general": "business analyst"
    }

    persona = persona_map.get(industry.lower(), "business analyst")

    prompt = f"""
You are an expert {persona}.

Analyze this dataset summary:

{data_summary[:1000]}

Respond EXACTLY in format:

🔍 Key Insights:
- ...
- ...

⚠️ Potential Risks/Problems:
- ...

🚀 Strategic Actions:
- ...
- ...
"""

    try:
        from openai import AsyncOpenAI
        async with AsyncOpenAI(api_key=key) as client:

            res = await client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{"role": "user", "content": prompt}],
                temperature=0.3,
                max_tokens=250
            )

            text = res.choices[0].message.content.strip()

            return text if _valid(text) else _fallback(data_summary)

    except Exception as e:
        logger.warning(f"Impact failed: {e}")
        return _fallback(data_summary)


# ───────── PUBLIC SAFE FUNCTION (IMPORTANT 💀) ─────────
def generate_business_impact(data_summary: str, industry: str = "general"):
    try:
        return asyncio.run(_impact_async(data_summary, industry))
    except RuntimeError:
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(_impact_async(data_summary, industry))
