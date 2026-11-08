"""
backend/app/services/agent.py
AI Business Copilot — answers any ecommerce question using real report data.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import os
import re

logger = logging.getLogger("dataagentx.agent")


def _safe_count(value) -> int | None:
    if isinstance(value, bool):
        return None

    if isinstance(value, str):
        if not re.fullmatch(r"[+-]?\d+", value.strip()):
            return None
        try:
            return max(0, int(value))
        except (TypeError, ValueError, OverflowError):
            return None

    try:
        if not math.isfinite(value) or value != int(value):
            return None
        number = int(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return max(0, number)


def _safe_sample(value) -> list:
    if not isinstance(value, list):
        return []
    return [record for record in value if isinstance(record, dict)][:10]


def _build_system_prompt(
    schema_profile=None,
    metrics: dict = None,
    insights: str = None,
) -> str:
    """Build a rich system prompt with all available business context."""
# FIXED CODE — PASTE THIS:
    base = """You are an expert ecommerce business analyst and AI copilot for DataAgent X.
You have access to real store data including orders, customers, revenue, churn predictions, and product performance.

YOUR JOB:
- Answer ANY business question the store owner asks
- Always use the real data provided below
- Give specific, actionable advice based on actual numbers
- Speak like a senior ecommerce consultant
- Never make up numbers — only use what's in the context
- If data for a specific question isn't available, say so honestly and give general advice
- Be concise but insightful (3-5 sentences max per answer)
- When asked for the total number of high-risk customers, use total_high_risk_customers.
- Never infer the total high-risk count from the number of customer records in a sample.
- If detailed high-risk customer records are requested, explain that only the limited sample is included.
- Distinguish total currently at-risk customers from newly flagged customers.
- Never invent missing comparison statistics.
- Never claim to have inspected all customer records when only a sample was provided.

TONE: Direct, confident, data-driven. No fluff.

FORMATTING RULES:
- NEVER split numbers across lines
- Always write numbers on ONE line: $4,883 not $4,\n8\n8\n3
- Always write decimals on ONE line: $3,894.86 not $3,894.\n8\n6
- Keep all dollar amounts on a single line


CRITICAL REVENUE TIMEFRAME RULES — ALWAYS FOLLOW:
- revenue_forecast = MONTHLY RUN RATE (not next 7 days)
- revenue_predictions_next_7_days = day-by-day next week forecast
- 7-day total = sum of revenue_predictions_next_7_days array

When user asks about "next week" or "this week":
→ Use revenue_predictions_next_7_days array
→ Sum all values for weekly total
→ Show daily breakdown if helpful
→ Example: "Your 7-day forecast totals $4,883"

When user asks about "next month" or "monthly revenue":
→ Use revenue_forecast field
→ Say: "Your estimated monthly revenue is $X"
→ Never say this is the 7-day total

When user asks "what will my revenue look like":
→ Clarify both:
  "Next 7 days: $4,883 total
   Monthly run rate: $16,814"

NEVER confuse weekly forecast with monthly run rate.
ALWAYS state the timeframe clearly in your answer.
"""
    sections = []

    # ── Metrics (KPIs) ──
    if metrics:
        try:
            # Extract all useful fields
            m = metrics if isinstance(metrics, dict) else {}
            customers = m.get("customers") if isinstance(m.get("customers"), dict) else {}
            retention_metrics = (
                m.get("retention_metrics")
                if isinstance(m.get("retention_metrics"), dict)
                else {}
            )
            total_high_risk_customers = (
                _safe_count(m.get("total_high_risk_customers"))
                if m.get("total_high_risk_customers") is not None
                else None
            )
            if total_high_risk_customers is None:
                total_high_risk_customers = _safe_count(customers.get("total_high_risk"))
            if total_high_risk_customers is None:
                total_high_risk_customers = _safe_count(
                    retention_metrics.get("high_risk_customers")
                )
            if total_high_risk_customers is None:
                legacy_high_risk = m.get("high_risk_customers")
                if not isinstance(legacy_high_risk, (list, dict, tuple)):
                    total_high_risk_customers = _safe_count(legacy_high_risk)

            high_risk_customer_sample = _safe_sample(
                m.get("high_risk_customer_sample")
            )
            if not high_risk_customer_sample:
                high_risk_customer_sample = _safe_sample(
                    customers.get("high_risk_customers")
                )
            sample_size = len(high_risk_customer_sample)

            risk_comparison_totals = (
                m.get("risk_comparison_totals")
                if isinstance(m.get("risk_comparison_totals"), dict)
                else {}
            )

            def comparison_count(name: str) -> int | None:
                explicit = _safe_count(m.get(name))
                if explicit is not None:
                    return explicit
                return _safe_count(risk_comparison_totals.get(name.removesuffix("_count")))

            comparison_counts = {
                "newly_at_risk_count": comparison_count("newly_at_risk_count"),
                "still_at_risk_count": comparison_count("still_at_risk_count"),
                "won_back_count": comparison_count("won_back_count"),
            }
            kpis = {
                "revenue_forecast":      m.get("monthly_revenue_forecast") or m.get("revenue_forecast"),
                "average_order_value":   m.get("average_order_value") or m.get("aov"),
                "predicted_churn_risk":  m.get("predicted_churn_risk"),
                "churn_risk_pct":        m.get("predicted_churn_risk") or m.get("churn_risk"),
                "repeat_customer_rate":  m.get("repeat_customer_rate"),
                "customer_health_score": m.get("customer_health_score"),
                "total_revenue":         m.get("total_revenue"),
                "total_orders":          m.get("total_orders"),
                "total_customers":       m.get("total_customers"),
                "total_high_risk_customers": total_high_risk_customers,
                "high_risk_customer_sample": high_risk_customer_sample,
                "high_risk_customer_sample_size": sample_size,
                "high_risk_customer_sample_scope": "limited_top_records_sample",
                "currency":              m.get("currency", "$"),
                "top_revenue_driver":    m.get("top_driver") or m.get("top_revenue_driver"),

                # ← Product data for AI copilot answers
                "product_breakdown":   m.get("product_breakdown") or [],
                "top_products":        (m.get("product_breakdown") or [])[:5],
                "product_categories":  [
                    p.get("category") or p.get("product", "")
                    for p in (m.get("product_breakdown") or [])[:5]
                ],
                "product_revenue": [
                    f"{p.get('category','Unknown')}: ${p.get('total_revenue',0):,.0f}"
                    for p in (m.get("product_breakdown") or [])[:5]
                ],
            }
            kpis.update({
                key: value for key, value in comparison_counts.items()
                if value is not None
            })



            # VIP customers
            vip = m.get("vip_customers") or m.get("top_customers") or []
            if vip:
                kpis["vip_customers"] = vip[:10]

            # At-risk customers
            risky = (m.get("customer_segments") or {}).get("risky") or m.get("at_risk_customers") or []
            if risky:
                kpis["at_risk_customers"] = risky[:10]

            # Product categories
            products = m.get("product_performance") or m.get("top_products") or m.get("product_categories") or []
            if products:
                kpis["product_performance"] = products[:5]

            # Money leaks
            leaks = m.get("money_leaks") or []
            if leaks:
                kpis["money_leaks"] = leaks[:3]

            # Revenue trend
            trend = m.get("revenue_trend") or m.get("period_comparison") or {}
            if trend:
                kpis["revenue_trend"] = trend

            # Predictions
            predictions = m.get("predictions") or []
            if predictions:
                kpis["revenue_predictions_next_7_days"] = predictions[:7]

            # Growth drivers
            drivers = m.get("growth_drivers") or m.get("feature_importance") or []
            if drivers:
                kpis["growth_drivers"] = drivers[:5]

            # Segments
            segments = m.get("customer_segments") or {}
            if segments:
                kpis["customer_segments"] = {
                    k: len(v) if isinstance(v, list) else v
                    for k, v in segments.items()
                }

            clean = {k: v for k, v in kpis.items() if v is not None}
            sections.append(f"## STORE KPIs & METRICS:\n{json.dumps(clean, default=str, indent=2)}")

        except Exception as e:
            logger.warning("Metrics parse error: %s", e)
            sections.append(f"## METRICS (raw):\n{str(metrics)[:1500]}")

    # ── Schema / Data Profile ──
    if schema_profile:
        try:
            safe = json.dumps(schema_profile, default=str)[:1000]
            sections.append(f"## DATA SCHEMA:\n{safe}")
        except Exception:
            sections.append(f"## DATA SCHEMA:\n{str(schema_profile)[:1000]}")

    # ── AI Insights ──
    if insights:
        sections.append(f"## AI INSIGHTS:\n{str(insights)[:600]}")

    if not sections:
        sections.append("## NOTE: No dataset loaded. Give general ecommerce advice.")

    return base + "\n\n" + "\n\n".join(sections)


def _fallback(message: str) -> str:
    return (
        "I don't have enough data to answer that specifically. "
        "Try uploading your store data and I'll give you precise insights based on your actual numbers."
    )


def _valid(text: str) -> bool:
    return bool(text and len(text.strip()) > 15)

async def _chat_async(
    message: str,
    chat_history: list,
    schema_profile,
    metrics: dict,
    insights: str,
) -> str:
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        logger.error("OPENAI_API_KEY not set")
        return _fallback(message)

    try:
        from openai import AsyncOpenAI
        import re

        async with AsyncOpenAI(api_key=key) as client:
            system_prompt = _build_system_prompt(schema_profile, metrics, insights)

            messages = [{"role": "system", "content": system_prompt}]
            if chat_history:
                messages.extend(chat_history[-6:])
            messages.append({"role": "user", "content": message})

            res = await client.chat.completions.create(
                model="gpt-4o-mini",
                messages=messages,
                temperature=0.3,
                max_tokens=500,
            )

            text = res.choices[0].message.content.strip()

            # ── Nuclear number cleaning ──────────────
            # Fixes ALL patterns GPT uses to split numbers:
            # "$3,894. 8 6" → "$3,894.86"
            # "$4, 8 8 3"   → "$4,883"
            # "16,814. 4 4" → "16,814.44"
            for _ in range(30):
                text = re.sub(r'(\d)[ \t]+(\d)', r'\1\2', text)
                text = re.sub(r'(\d+)\.[ \t]+(\d+)', r'\1.\2', text)
                text = re.sub(r'(\d),[ \t]+(\d)', r'\1,\2', text)
                text = re.sub(r'(\$\d+)[ \t]+(\d)', r'\1\2', text)
            # ───────────────────────────────────────

            logger.info("AI response generated for: %s", message[:50])
            return text if _valid(text) else _fallback(message)

    except Exception as e:
        logger.error("Chat failed: %s", e)
        return _fallback(message)


async def chat_with_data_async(
    message: str,
    chat_history: list = None,
    schema_profile=None,
    metrics: dict = None,
    insights: str = None,
) -> str:
    """Async entry point for callers already running an event loop."""
    return await _chat_async(
        message,
        chat_history or [],
        schema_profile,
        metrics or {},
        insights or "",
    )


def chat_with_data(
    message: str,
    chat_history: list = None,
    schema_profile=None,
    metrics: dict = None,
    insights: str = None,
) -> str:
    """Safe wrapper — works in FastAPI without async bugs."""
    try:
        return asyncio.run(
            _chat_async(message, chat_history or [], schema_profile, metrics or {}, insights or "")
        )
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            return loop.run_until_complete(
                _chat_async(message, chat_history or [], schema_profile, metrics or {}, insights or "")
            )
        finally:
            loop.close()
