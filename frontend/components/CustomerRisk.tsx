"use client";

import {
  AlertTriangle,
  CheckCircle2,
  CircleMinus,
  MessageSquare,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import { useReducedMotion } from "framer-motion";
import ProvenanceTag from "@/components/ui/ProvenanceTag";
import { askCopilot } from "@/lib/copilotEvents";

interface RiskCustomer {
  id: string;
  score: number;
  reason?: string;
  inactive_days?: number;
  status?: "new" | "still_at_risk" | "won_back";
}

interface RiskComparisonTotals {
  newly_at_risk?: number;
  still_at_risk?: number;
  won_back?: number;
}

// One customer row: id, reason, and the existing risk score (as a % plus a bar).
function RiskRow({ c, tone }: { c: RiskCustomer; tone: "amber" | "red" }) {
  const pct = Math.round(c.score * 100);
  const width = Math.min(100, Math.max(0, pct));
  const text = tone === "amber" ? "text-amber-300" : "text-red-300";
  const bar = tone === "amber" ? "bg-amber-400" : "bg-red-400";

  return (
    <li className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-white">{c.id}</p>
        <p className="break-words text-xs text-slate-400">
          {c.reason || "Low engagement"}
          {typeof c.inactive_days === "number"
            ? ` · Inactive ${c.inactive_days} days`
            : ""}
        </p>
      </div>
      <div className="w-20 shrink-0 text-right">
        <p className={`text-sm font-extrabold tabular-nums ${text}`}>{pct}%</p>
        <div
          className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.08]"
          aria-hidden="true"
        >
          <div className={`h-full rounded-full ${bar}`} style={{ width: `${width}%` }} />
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500">Risk score</p>
      </div>
    </li>
  );
}

export default function CustomerRisk({
  customers,
  wonBack = [],
  newlyAtRisk = [],
  stillAtRisk = [],
  totalHighRiskCount,
  comparisonTotals,
  showAsk = true,
}: {
  customers: RiskCustomer[];
  wonBack?: RiskCustomer[];
  newlyAtRisk?: RiskCustomer[];
  stillAtRisk?: RiskCustomer[];
  totalHighRiskCount?: number;
  comparisonTotals?: RiskComparisonTotals;
  /** Hide the "Ask the Copilot" button on pages that have no Copilot. */
  showAsk?: boolean;
}) {
  const reduce = useReducedMotion();

  const toCount = (value: number | undefined, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0
      ? Math.floor(value)
      : fallback;

  const newlyAtRiskCount = toCount(
    comparisonTotals?.newly_at_risk,
    newlyAtRisk.length,
  );
  const stillAtRiskCount = toCount(
    comparisonTotals?.still_at_risk,
    stillAtRisk.length,
  );
  const wonBackCount = toCount(
    comparisonTotals?.won_back,
    wonBack.length,
  );

  // Keep display lists bounded, while headings use the full counts when available.
  const visibleCustomers = (customers || []).slice(0, 10);
  const visibleWonBack = wonBack.slice(0, 10);
  const visibleNewlyAtRisk = newlyAtRisk.slice(0, 10);
  const visibleStillAtRisk = stillAtRisk.slice(0, 10);

  const hasComparison =
    visibleNewlyAtRisk.length > 0 ||
    visibleStillAtRisk.length > 0 ||
    visibleWonBack.length > 0 ||
    newlyAtRiskCount > 0 ||
    stillAtRiskCount > 0 ||
    wonBackCount > 0;

  const totalAtRisk = hasComparison
    ? newlyAtRiskCount + stillAtRiskCount
    : toCount(totalHighRiskCount, customers?.length || 0);

  return (
    <section
      aria-label="Customers at risk of leaving"
      className="rounded-2xl border border-red-500/15 bg-[#0E1424] p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2">
        <AlertTriangle size={18} className="text-red-400" aria-hidden="true" />
        <h3 className="text-lg font-bold text-white">Customers at risk of leaving</h3>
        <ProvenanceTag kind="model" />
        <span className="ml-auto text-sm tabular-nums text-slate-400">
          {totalAtRisk} flagged
        </span>
      </div>
      <p className="mb-5 mt-1 text-xs text-slate-500">
        {hasComparison
          ? "Compared with your previous report."
          : "First report, so there is nothing to compare against yet."}
      </p>

      {/* ── COMPARISON MODE (after 2nd upload) ── */}
      {hasComparison ? (
        <div className="space-y-4">

          {/* Newly flagged: most urgent, shown first */}
          {visibleNewlyAtRisk.length > 0 && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.07] p-4">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles size={14} className="text-amber-300" aria-hidden="true" />
                <h4 className="text-sm font-semibold text-amber-200">
                  Newly flagged ({newlyAtRiskCount})
                </h4>
              </div>
              <ul className="space-y-2">
                {visibleNewlyAtRisk.map((c, i) => (
                  <RiskRow key={`${c.id}-${i}`} c={c} tone="amber" />
                ))}
              </ul>
            </div>
          )}

          {/* Still at risk */}
          {visibleStillAtRisk.length > 0 && (
            <div className="rounded-xl border border-red-500/20 bg-red-500/[0.07] p-4">
              <div className="mb-3 flex items-center gap-2">
                <TrendingDown size={14} className="text-red-300" aria-hidden="true" />
                <h4 className="text-sm font-semibold text-red-200">
                  Still at risk ({stillAtRiskCount})
                </h4>
              </div>
              <ul className="space-y-2">
                {visibleStillAtRisk.map((c, i) => (
                  <RiskRow key={`${c.id}-${i}`} c={c} tone="red" />
                ))}
              </ul>
            </div>
          )}

          {/* Previously high-risk, not currently flagged */}
          {visibleWonBack.length > 0 && (
            <div className="rounded-xl border border-slate-500/20 bg-slate-500/[0.08] p-4">
              <div className="mb-3 flex items-center gap-2">
                <CircleMinus size={14} className="text-slate-300" aria-hidden="true" />
                <h4 className="text-sm font-semibold text-slate-200">
                  Not currently flagged as high risk ({wonBackCount})
                </h4>
              </div>
              <ul className="divide-y divide-white/[0.06]">
                {visibleWonBack.map((c, i) => (
                  <li
                    key={`${c.id}-${i}`}
                    className="flex items-center justify-between gap-4 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{c.id}</p>
                      <p className="text-xs text-slate-400">
                        Was flagged before; not listed as high-risk in this report
                      </p>
                    </div>
                    <span className="ml-4 shrink-0 text-xs font-semibold text-slate-300">
                      Not flagged
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* All good state */}
          {visibleWonBack.length > 0 && newlyAtRiskCount === 0 && stillAtRiskCount === 0 && (
            <div className="py-6 text-center">
              <CheckCircle2 size={32} className="mx-auto mb-3 text-emerald-400" aria-hidden="true" />
              <p className="text-sm font-bold text-emerald-300">No customers at risk</p>
              <p className="mt-1 text-xs text-slate-500">Every previously flagged customer is clear in this report.</p>
            </div>
          )}

        </div>
      ) : (

        /* ── FLAT LIST MODE (first upload) ── */
        <div>
          {visibleCustomers.length > 0 ? (
            <ul className="space-y-2">
              {visibleCustomers.map((c, i) => (
                <RiskRow key={`${c.id}-${i}`} c={c} tone="red" />
              ))}
            </ul>
          ) : (
            <p className="py-8 text-center text-sm text-slate-500">
              No high-risk customers detected
            </p>
          )}
        </div>
      )}

      {showAsk && totalAtRisk > 0 && (
        <div className="mt-5 flex justify-end border-t border-white/[0.06] pt-4">
          <button
            type="button"
            onClick={() =>
              askCopilot(
                "Which of my at-risk customers should I contact first, and what should I say to them?",
                "ai-copilot",
                !reduce
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-violet-300 transition-colors hover:bg-violet-500/10"
          >
            <MessageSquare size={12} aria-hidden="true" />
            Ask the Copilot who to contact first
          </button>
        </div>
      )}
    </section>
  );
}