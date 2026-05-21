from app.services.ai import call_openai

async def generate_ai_explanation(
    insights,
    feature_importance,
    alerts,
    churn_data,
    context,
):
    try:
        prompt = f"""
You are a senior business analyst AI.

Explain this data clearly and professionally.

TARGET: {context.get("target")}
MODEL: {context.get("model")}

INSIGHTS:
{insights}

FEATURE IMPORTANCE:
{feature_importance}

ALERTS:
{alerts}

CHURN RISK CUSTOMERS:
{churn_data}

TASK:
1. Explain WHY performance is changing
2. Explain WHAT is driving results
3. Highlight RISKS (churn, drop, instability)
4. Give ACTIONABLE reasoning (not generic)

Keep it concise but powerful.
"""

        return await call_openai(prompt)

    except Exception:
        return "AI explanation unavailable"
