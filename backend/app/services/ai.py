from __future__ import annotations

import hashlib
import logging
import os
from collections import OrderedDict
from typing import Any

logger = logging.getLogger("dataagentx.ai")

# ─────────────────────────────────────────────
# CACHE
# ─────────────────────────────────────────────

_CACHE: OrderedDict[str, Any] = OrderedDict()
_MAX_CACHE_SIZE = 500


# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────

def _clean_lines(text: str) -> list[str]:
    return [
        line.strip("- •\t ").strip()
        for line in text.splitlines()
        if line.strip()
    ]


def _safe_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, tuple):
        return list(value)
    return [value]


def _as_pairs(fi: Any) -> list[tuple[str, float]]:
    """
    Normalize feature importance inputs.

    Accepts:
    - [('feature', 0.2), ...]
    - [{'feature': 'x', 'importance': 0.2}, ...]
    """

    out: list[tuple[str, float]] = []

    for item in _safe_list(fi)[:10]:
        try:
            if isinstance(item, dict):
                name = str(item.get("feature") or item.get("name") or "Feature")
                val = float(item.get("importance", item.get("value", 0)) or 0)
                out.append((name, val))
            elif isinstance(item, (list, tuple)) and len(item) >= 2:
                out.append((str(item[0]), float(item[1]) if item[1] is not None else 0.0))
        except Exception:
            continue

    return out


def _format_feature_importance(fi: Any) -> list[str]:
    return [f"{name}: {round(val * 100, 1)}%" for name, val in _as_pairs(fi)[:5]]


def _format_alerts(alerts: Any) -> list[str]:
    out: list[str] = []
    for a in _safe_list(alerts)[:5]:
        try:
            if isinstance(a, dict) and a.get("message"):
                out.append(str(a["message"]))
            elif isinstance(a, str) and a.strip():
                out.append(a.strip())
        except Exception:
            continue
    return out


def _format_churn(churn: Any) -> list[str]:
    out: list[str] = []
    for c in _safe_list(churn)[:5]:
        try:
            if isinstance(c, dict):
                cid = c.get("customer_id") or c.get("id") or "Customer"
                risk_val = c.get("churn_risk", c.get("score", 0))
                risk = round(float(risk_val or 0) * 100)
                out.append(f"{cid} ({risk}%)")
            elif isinstance(c, str) and c.strip():
                out.append(c.strip())
        except Exception:
            continue
    return out


def _build_business_context(context: dict[str, Any]) -> str:
    revenue_forecast = context.get("monthly_revenue_forecast", 0)
    repeat_rate = context.get("repeat_customer_rate", 0)
    aov = context.get("average_order_value", 0)
    churn_risk = context.get("predicted_churn_risk", 0)
    customer_health = context.get("customer_health_score", 0)
    top_drivers = context.get("top_drivers", [])
    money_leaks = context.get("money_leaks", [])
    vip_customers = context.get("vip_customers", [])
    risky_customers = context.get("risky_customers", [])
    forecast_band = context.get("forecast_confidence_range", {})

    upper = forecast_band.get("upper", []) if isinstance(forecast_band, dict) else []
    lower = forecast_band.get("lower", []) if isinstance(forecast_band, dict) else []

    return f"""
STORE HEALTH
--------------
Revenue Forecast: ${revenue_forecast}
Repeat Customer Rate: {repeat_rate}%
Average Order Value: ${aov}
Predicted Churn Risk: {churn_risk}%
Customer Health Score: {customer_health}%

FORECAST RANGE
--------------
Upper: {upper[:3]}
Lower: {lower[:3]}

TOP REVENUE DRIVERS
--------------
{chr(10).join(map(str, top_drivers[:5]))}

MONEY LEAKS
--------------
{chr(10).join(map(str, money_leaks[:5]))}

VIP CUSTOMERS
--------------
{chr(10).join(map(str, vip_customers[:10]))}

AT-RISK CUSTOMERS
--------------
{chr(10).join(map(str, risky_customers[:10]))}
""".strip()


# ─────────────────────────────────────────────
# PROMPTS
# ─────────────────────────────────────────────

def _build_summary_prompt(
    insights: Any,
    feature_importance: Any,
    alerts: Any,
    churn_data: Any,
    context: dict[str, Any],
) -> str:
    target = context.get("target", "performance")
    model = context.get("model", "AI model")
    business_context = _build_business_context(context)

    fi_text = "\n".join(_format_feature_importance(feature_importance))
    insights_text = "\n".join(_safe_list(insights)[:5])
    alerts_text = "\n".join(_format_alerts(alerts))
    churn_text = "\n".join(_format_churn(churn_data))

    return f"""
You are an elite ecommerce growth consultant.

Your job is to generate a premium executive summary for a Shopify analytics SaaS dashboard.

BUSINESS CONTEXT:
- Target metric: {target}
- Model used: {model}

SALES / REVENUE DRIVERS:
{fi_text}

KEY SALES INSIGHTS:
{insights_text}

ALERTS:
{alerts_text}

CHURN RISKS:
{churn_text}

BUSINESS INTELLIGENCE:
{business_context}

RULES:
1. Sound like a premium ecommerce strategist.
2. Write for Shopify founders, not data scientists.
3. Focus on revenue, retention, churn, customer behavior, and profitability.
4. Explain business impact clearly.
5. Include 1-2 strategic actions naturally.
6. Avoid technical ML language.
7. Avoid generic phrases like "data suggests".
8. Make insights feel premium and executive-level.
9. Keep under 120 words.
10. Prioritize clarity and business value.
11. Highlight revenue risks naturally.
12. Mention opportunities for growth when relevant.
13. Explain WHY the issue matters commercially.
14. Sound like an experienced ecommerce operator.
15. Make the founder feel informed and guided.
16. Emphasize business consequences, not statistics.
17. Avoid sounding overly optimistic or robotic.
18. Include urgency subtly when retention or churn issues exist.

TONE:
- Strategic
- Confident
- Concise
- Founder-focused
- Premium SaaS quality

OUTPUT:
Return ONLY one premium executive summary paragraph.
""".strip()


def _build_recommendation_prompt(
    insights: Any,
    feature_importance: Any,
    target: str,
    industry: str,
    churn_data: Any,
    context: dict[str, Any] | None = None,
) -> str:
    context = context or {}
    context = {
        **context,
        "top_drivers": _format_feature_importance(feature_importance),
        "risky_customers": _format_churn(churn_data),
    }
    business_context = _build_business_context(context)
    fi_text = "\n".join(_format_feature_importance(feature_importance))
    churn_text = "\n".join(_format_churn(churn_data))
    insights_text = "\n".join(_safe_list(insights)[:5])

    return f"""
You are a senior ecommerce growth consultant.

Generate 3-5 premium business recommendations for a Shopify/ecommerce SaaS dashboard.

BUSINESS CONTEXT:
- Industry: {industry}
- Target: {target}

TOP DRIVERS:
{fi_text}

CHURN RISKS:
{churn_text}

KEY INSIGHTS:
{insights_text}

BUSINESS INTELLIGENCE:
{business_context}

RULES:
1. Recommendations must sound like premium ecommerce consulting advice.
2. Focus on revenue growth, retention, AOV, conversion, and profitability.
3. Avoid generic business advice.
4. Make every recommendation actionable.
5. Avoid technical or ML terminology.
6. Keep recommendations concise and executive-level.
7. Prefer insights that directly improve revenue or reduce churn.
8. Recommendations should feel expensive and strategic.
9. Output bullet points only.

Possible business risks may include:
- weak repeat purchasing
- high churn exposure
- discount dependency
- inactive VIP customers
- revenue concentration
- declining retention

GOOD EXAMPLES:
- Increase repeat purchase incentives for high-value customer cohorts
- Reduce dependency on aggressive discount campaigns to protect margins
- Prioritize reactivation campaigns for inactive VIP customers
- Improve bundle offers to raise average order value
- Focus ad spend on high-retention customer segments
""".strip()


# ─────────────────────────────────────────────
# OPENAI CALL
# ─────────────────────────────────────────────

async def _call_openai(prompt: str) -> str | None:
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        return None

    model = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"

    try:
        from openai import AsyncOpenAI

        client = AsyncOpenAI(api_key=key)
        res = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=350,
            temperature=0.78,
        )

        content = res.choices[0].message.content
        return content.strip() if content else None

    except Exception as e:
        logger.warning("OpenAI failed: %s", e)
        return None


# ─────────────────────────────────────────────
# FALLBACKS
# ─────────────────────────────────────────────

def _fallback_summary(
    insights: Any,
    feature_importance: Any,
    churn_data: Any,
    context: dict[str, Any],
) -> str:
    drivers = [name.replace("_", " ").title() for name, _ in _as_pairs(feature_importance)[:3]]
    drivers_text = ", ".join(drivers) if drivers else "pricing strategy and customer behavior"
    repeat_rate = context.get("repeat_customer_rate", 0)

    churn_note = ""
    if churn_data:
        churn_note = (
            " Customer inactivity signals are increasing among several buyer segments, creating potential retention pressure."
        )

    return (
        f"Revenue performance is currently influenced heavily by {drivers_text}. "
        f"The business shows moderate customer engagement levels, with repeat purchase behavior currently around {repeat_rate}%. "
        f"Growth remains healthy overall, but retention stability and customer reactivation should become higher strategic priorities.{churn_note} "
        f"Improving repeat purchases and reducing dependency on discount-driven conversions could significantly strengthen long-term profitability."
    )


def _fallback_recommendations(feature_importance: Any, target: str) -> list[str]:
    top = _as_pairs(feature_importance)[0][0] if _as_pairs(feature_importance) else "customer retention"
    return [
        f"Improve {top} performance to strengthen long-term {target} growth.",
        "Increase repeat purchase incentives for existing customers.",
        "Launch win-back campaigns for inactive high-value buyers.",
        "Optimize pricing and discount strategy to protect profit margins.",
        "Focus marketing spend on high-retention customer segments.",
    ]


# ─────────────────────────────────────────────
# MAIN FUNCTIONS
# ─────────────────────────────────────────────

async def generate_ai_summary(
    insights: Any,
    feature_importance: Any,
    alerts: Any = None,
    churn_data: Any = None,
    context: dict[str, Any] | None = None,
) -> str:
    context = context or {}

    prompt = _build_summary_prompt(
        insights,
        feature_importance,
        alerts,
        churn_data,
        context,
    )

    key = hashlib.md5(prompt.encode()).hexdigest()
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]

    result = await _call_openai(prompt)
    if not result or len(result) < 40:
        result = _fallback_summary(insights, feature_importance, churn_data, context)

    if len(_CACHE) >= _MAX_CACHE_SIZE:
        _CACHE.popitem(last=False)

    _CACHE[key] = result
    return result


async def generate_ai_recommendations(
    insights: Any,
    feature_importance: Any,
    target: str,
    industry: str,
    churn_data: Any = None,
    context: dict[str, Any] | None = None,
) -> list[str]:
    prompt = _build_recommendation_prompt(
        insights,
        feature_importance,
        target,
        industry,
        churn_data,
        context=context,
    )

    key = hashlib.md5(prompt.encode()).hexdigest()
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]

    result = await _call_openai(prompt)
    if not result:
        return _fallback_recommendations(feature_importance, target)

    lines = _clean_lines(result)
    if not lines:
        lines = _fallback_recommendations(feature_importance, target)

    if len(_CACHE) >= _MAX_CACHE_SIZE:
        _CACHE.popitem(last=False)

    _CACHE[key] = lines
    return lines[:5]
