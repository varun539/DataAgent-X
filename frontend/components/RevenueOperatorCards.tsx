"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  Download,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Sparkles,
  TrendingDown,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";

interface RevenueOperatorCardsProps {
  report: Record<string, any> | null | undefined;
  riskCount: number;
  churnRisk: number;
  isPro?: boolean;
  onUpgrade?: () => void;
  onAskCopilot?: (prompt: string) => void;
}

interface WinbackDraft {
  subject: string;
  preview_text: string;
  email_body: string;
  sms_followup: string;
  provider?: string;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "https://api.dataagentx.app";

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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draft, setDraft] = useState<WinbackDraft | null>(null);
  const [csvDownloading, setCsvDownloading] = useState(false);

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
  const aovNum = Number(report.average_order_value ?? report.aov ?? 0) || 0;

  // ── Card 3: VIP & 1-Click Win-Back Agent (Pro) ──────────────
  const vipList: any[] = Array.isArray(segments.loyal)
    ? segments.loyal
    : Array.isArray(report.vip_customers)
    ? report.vip_customers
    : [];
  const topRiskySample = riskyList
    .slice(0, 5)
    .map((c) => c?.customer_id || c?.name || c?.email || "High-risk buyer");

  const winbackPrompt = `Draft a short, high-converting win-back email for our ${totalHighRisk} high-risk customers (top sample: ${
    topRiskySample.length ? topRiskySample.join(", ") : "inactive repeat buyers"
  }) with a predicted churn risk of ${churnRisk}%. Focus on margin-safe urgency without steep discounting.`;

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleGenerateWinback = async () => {
    setModalOpen(true);
    setDraftLoading(true);
    setDraftError(null);
    setDraft(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (!token) {
        throw new Error("Please sign in again to generate a win-back draft.");
      }

      const res = await fetch(`${API_BASE}/winback/draft`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          high_risk_count: Number(totalHighRisk) || 0,
          churn_risk_pct: Number(churnRisk) || 0,
          vip_count: vipList.length,
          aov: aovNum,
          top_leak: leakTitle,
          sample_customers: topRiskySample,
          tone: "warm_urgent",
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.detail || `Failed to generate draft (${res.status})`);
      }

      const data: WinbackDraft = await res.json();
      setDraft(data);
    } catch (err: any) {
      setDraftError(err?.message || "Could not generate win-back copy.");
    } finally {
      setDraftLoading(false);
    }
  };

  const handleDownloadCsv = async () => {
    const reportId = report?.id;
    if (!reportId) return;
    setCsvDownloading(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        throw new Error("Please sign in again to download the CSV.");
      }
      const res = await fetch(`${API_BASE}/export/risky-csv/${reportId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.detail || `Failed to download CSV (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `risky-customers-${String(reportId).slice(0, 8)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error(err?.message || "Could not download CSV.");
    } finally {
      setCsvDownloading(false);
    }
  };

  return (
    <>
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
            {netMargin !== null && (
              <span>
                Margin: <strong className="text-zinc-200">{fmtPct(netMargin)}</strong>
              </span>
            )}
            {refundRate !== null && (
              <span>
                Refunds: <strong className="text-zinc-200">{fmtPct(refundRate)}</strong>
              </span>
            )}
            {discountRate !== null && (
              <span>
                Discounts: <strong className="text-zinc-200">{fmtPct(discountRate)}</strong>
              </span>
            )}
            {netMargin === null && refundRate === null && (
              <span>
                {moneyLeaks.length} active {moneyLeaks.length === 1 ? "leak" : "leaks"} flagged
              </span>
            )}
          </div>
          {onAskCopilot && (
            <button
              type="button"
              onClick={() =>
                onAskCopilot("What is our biggest profit or revenue leak right now and how do we fix it?")
              }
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
              <span>
                <strong className="text-zinc-200">{newlyAtRisk}</strong> newly flagged since last report
              </span>
            ) : (
              <span>
                AOV: <strong className="text-zinc-200">{fmtMoney(aovNum)}</strong> at risk of slipping
              </span>
            )}
          </div>
          {onAskCopilot && (
            <button
              type="button"
              onClick={() =>
                onAskCopilot("Which high-risk customers should we prioritize first to cut churn?")
              }
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-rose-300 hover:text-rose-200"
            >
              <Users className="h-3.5 w-3.5" />
              Prioritize segments
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={csvDownloading || !report?.id}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {csvDownloading ? "Downloading…" : "Download CSV"}
          </button>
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
            Draft a margin-safe win-back email &amp; Day-3 SMS for your at-risk cohort.
          </p>

          {isPro ? (
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={handleGenerateWinback}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate Email
              </button>
              <button
                type="button"
                onClick={() => copyText("prompt", winbackPrompt)}
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
              >
                {copiedKey === "prompt" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === "prompt" ? "Copied" : "Copy prompt"}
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

      {/* Pro Win-Back Draft Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-2xl rounded-2xl border border-indigo-500/30 bg-zinc-950 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  Pro Win-Back Sequence ({totalHighRisk} high-risk buyers)
                </h3>
                {draft?.provider && (
                  <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium uppercase text-indigo-300">
                    {draft.provider}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-[70vh] space-y-4 overflow-y-auto pr-1">
              {draftLoading && (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-zinc-400">
                  <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
                  Drafting margin-safe win-back email &amp; SMS...
                </div>
              )}

              {draftError && !draftLoading && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                  {draftError}
                </div>
              )}

              {draft && !draftLoading && (
                <>
                  {/* Subject Line */}
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                        <Mail className="h-3.5 w-3.5 text-indigo-400" />
                        Subject Line
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText("subject", draft.subject)}
                        className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                      >
                        {copiedKey === "subject" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedKey === "subject" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-zinc-100">{draft.subject}</p>
                    {draft.preview_text && (
                      <p className="mt-1 text-xs text-zinc-400">Preview: {draft.preview_text}</p>
                    )}
                  </div>

                  {/* Email Body */}
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                        Email Body
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText("body", draft.email_body)}
                        className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                      >
                        {copiedKey === "body" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedKey === "body" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-200">
                      {draft.email_body}
                    </pre>
                  </div>

                  {/* Day-3 SMS */}
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                        <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
                        Day-3 Follow-Up SMS
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText("sms", draft.sms_followup)}
                        className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                      >
                        {copiedKey === "sms" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedKey === "sms" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="mt-1.5 text-sm text-zinc-200">{draft.sms_followup}</p>
                  </div>
                </>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-zinc-800 pt-3">
              {draft && !draftLoading && (
                <button
                  type="button"
                  onClick={() =>
                    copyText("email", `Subject: ${draft.subject}\n\n${draft.email_body}`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
                >
                  {copiedKey === "email" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === "email" ? "Copied!" : "Copy Email"}
                </button>
              )}
              <button
                type="button"
                onClick={handleGenerateWinback}
                disabled={draftLoading}
                className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Regenerate
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
