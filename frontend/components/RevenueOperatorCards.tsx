"use client";

import React, { useState } from "react";
import { AlertTriangle, Crown, Lock, Sparkles, TrendingDown, Users, Copy, Check } from "lucide-react";

interface RevenueOperatorCardsProps {
  report: Record<string, any> | null | undefined;
  riskCount: number;
  churnRisk: number;
  isPro?: boolean;
  onUpgrade?: () => void;
  onAskCopilot?: (prompt: string) => void;
}

function fmtMoney(val: unknown): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return "$0";
  return num.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: num >= 100 ? 0 : 2,
  });
}

function fmtPct(val: unknown): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0%";
  return `${num.toFixed(1)}%`;
}

export default function RevenueOperatorCards({
  report,
  riskCount,
  churnRisk,
  isPro = false,
  onUpgrade,
  onAskCopilot,
}: RevenueOperatorCardsProps) {
  const [copied, setCopied] = useState(false);

  if (!report) return null;

  // ── Card 1: Revenue Leak / Profit Recovery ──────────────────
  const moneyLeaks: any[] = Array.isArray(report.money_leaks) ? report.money_leaks : [];
  const topLeak = moneyLeaks[0] ?? null;
  const leakTitle =
    typeof topLeak === "string"
      ? topLeak
      : topLeak?.title || topLeak?.issue || topLeak?.message || "No critical leaks detected";
  const leakSeverity =
    typeof topLeak === "object" && topLeak?.severity ? String(topLeak.severity).toUpperCase() : null;

  const profit = report.profit_summary && typeof report.profit_summary === "object" ? report.profit_summary : {};
  const netMargin = profit.net_margin_pct ?? profit.net_margin ?? null;
  const refundRate = profit.refund_rate_pct ?? profit.refund_rate ?? null;
  const discountRate = profit.discount_rate_pct ?? profit.discount_rate ?? null;

  // ── Card 2: Churn & Retention Operator ──────────────────────
  const segments =
    report.customer_segments && typeof report.customer_segments === "object" ? report.customer_segments : {};
  const riskyList: any[] = Array.isArray(segments.risky) ? segments.risky : [];
  const totalHighRisk =
    report.customers?.total_high_risk ??
    report.total_high_risk_customers ??
    (riskCount || riskyList.length);
  const newlyAtRisk = report.newly_at_risk_count ?? report.risk_comparison_totals?.newly_at_risk ?? null;

  // ── Card 3: VIP & 1-Click Win-Back Agent (Pro) ──────────────
  const vipList: any[] = Array.isArray(segments.loyal)
    ? segments.loyal
    : Array.isArray(report.vip_customers)
    ? report.vip_customers
    : [];
  const topRiskySample = riskyList.slice(0, 3).map((c) => c?.customer_id || c?.name || c?.email || "High-risk buyer");

  const winbackPrompt = `Draft a short, high-converting win-back email for our ${totalHighRisk} high-risk customers (top sample: ${
    topRiskySample.length ? topRiskySample.join(", ") : "inactive repeat buyers"
  }) with a predicted churn risk of ${churnRisk}%. Focus on margin-safe urgency without steep discounting.`;

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(winbackPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {/* Card 1: Revenue Leak & Profit Recovery */}
      <div className="rounded-xl border border-amber-500/20 bg-zinc-900/70 p-4 shadow-sm backdrop-blur">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-400">
            <TrendingDown className="h-4 w-4" />
            Profit Recovery
          </span>
          {leakSeverity && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
              {leakSeverity}
            </span>
          )}
        </div>
        <p className="mt-2 line-clamp-2 text-sm font-medium text-zinc-100">{leakTitle}</p>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-400">
          {netMargin !== null && <span>Margin: <strong className="text-zinc-200">{fmtPct(netMargin)}</strong></span>}
          {refundRate !== null && <span>Refunds: <strong className="text-zinc-200">{fmtPct(refundRate)}</strong></span>}
          {discountRate !== null && <span>Discounts: <strong className="text-zinc-200">{fmtPct(discountRate)}</strong></span>}
          {netMargin === null && refundRate === null && (
            <span>{moneyLeaks.length} active {moneyLeaks.length === 1 ? "leak" : "leaks"} flagged</span>
          )}
        </div>
        {onAskCopilot && (
          <button
            type="button"
            onClick={() => onAskCopilot("What is our biggest profit or revenue leak right now and how do we fix it?")}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Fix with AI Copilot
          </button>
        )}
      </div>

      {/* Card 2: Churn & Retention Operator */}
      <div className="rounded-xl border border-rose-500/20 bg-zinc-900/70 p-4 shadow-sm backdrop-blur">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-rose-400">
            <AlertTriangle className="h-4 w-4" />
            Churn Operator
          </span>
          <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
            {churnRisk}% risk
          </span>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-2xl font-bold text-zinc-100">{totalHighRisk}</span>
          <span className="text-xs text-zinc-400">high-risk customers</span>
        </div>
        <div className="mt-2 text-xs text-zinc-400">
          {newlyAtRisk !== null ? (
            <span><strong className="text-zinc-200">{newlyAtRisk}</strong> newly flagged since last report</span>
          ) : (
            <span>AOV: <strong className="text-zinc-200">{fmtMoney(report.average_order_value ?? report.aov ?? 0)}</strong> at risk of slipping</span>
          )}
        </div>
        {onAskCopilot && (
          <button
            type="button"
            onClick={() => onAskCopilot("Which high-risk customers should we prioritize first to cut churn?")}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-rose-300 hover:text-rose-200"
          >
            <Users className="h-3.5 w-3.5" />
            Prioritize segments
          </button>
        )}
      </div>

      {/* Card 3: VIP & 1-Click Win-Back Agent (Pro) */}
      <div className="rounded-xl border border-indigo-500/25 bg-zinc-900/70 p-4 shadow-sm backdrop-blur">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-400">
            <Crown className="h-4 w-4" />
            Win-Back Agent
          </span>
          <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
            {isPro ? "PRO" : "PRO FEATURE"}
          </span>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-2xl font-bold text-zinc-100">{vipList.length}</span>
          <span className="text-xs text-zinc-400">VIP customers identified</span>
        </div>
        <p className="mt-2 text-xs text-zinc-400">
          Draft a margin-safe win-back sequence tailored to your at-risk cohort.
        </p>

        {isPro ? (
          <div className="mt-3 flex items-center gap-3">
            {onAskCopilot && (
              <button
                type="button"
                onClick={() => onAskCopilot(winbackPrompt)}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate Email
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy prompt"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onUpgrade}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
          >
            <Lock className="h-3.5 w-3.5" />
            Unlock Pro Win-Back
          </button>
        )}
      </div>
    </div>
  );
}
