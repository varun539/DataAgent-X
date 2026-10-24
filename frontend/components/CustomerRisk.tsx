"use client";

import { AlertTriangle, CheckCircle2, CircleMinus, Sparkles, TrendingDown } from "lucide-react";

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

export default function CustomerRisk({
  customers,
  wonBack = [],
  newlyAtRisk = [],
  stillAtRisk = [],
  totalHighRiskCount,
  comparisonTotals,
}: {
  customers: RiskCustomer[];
  wonBack?: RiskCustomer[];
  newlyAtRisk?: RiskCustomer[];
  stillAtRisk?: RiskCustomer[];
  totalHighRiskCount?: number;
  comparisonTotals?: RiskComparisonTotals;
}) {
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
    <div className="bg-white/[0.03] border border-red-500/10 rounded-2xl p-6">

      {/* Header */}
      <div className="flex items-center gap-2 mb-6">
        <AlertTriangle size={18} className="text-red-400" />
        <h3 className="text-lg font-bold text-white">
          Customers About to Leave
        </h3>
        <span className="ml-auto text-xs text-slate-500">
          {totalAtRisk} flagged
        </span>
      </div>

      {/* ── COMPARISON MODE (after 2nd upload) ── */}
      {hasComparison ? (
        <div className="space-y-4">

          {/* Previously high-risk, not currently flagged section */}
          {visibleWonBack.length > 0 && (
            <div className="p-4 rounded-xl bg-slate-500/10 border border-slate-500/20">
              <div className="flex items-center gap-2 mb-3">
                <CircleMinus size={14} className="text-slate-300" />
                <p className="text-slate-300 text-xs font-black uppercase tracking-widest">
                  Not Currently Flagged as High Risk ({wonBackCount})
                </p>
              </div>
              <div className="space-y-2">
                {visibleWonBack.map((c, i) => (
                  <div key={i} className="flex items-center justify-between py-2 border-b border-white/[0.06] last:border-0">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{c.id}</p>
                      <p className="text-[10px] text-slate-400">
                        Was flagged before; not listed as high-risk in this report
                      </p>
                    </div>
                    <span className="text-slate-300 text-xs font-black ml-4 shrink-0">
                      Not flagged
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Newly At Risk Section */}
          {visibleNewlyAtRisk.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles size={14} className="text-amber-400" />
                <p className="text-amber-400 text-xs font-black uppercase tracking-widest">
                  Newly Flagged ({newlyAtRiskCount})
                </p>
              </div>
              <div className="space-y-2">
                {visibleNewlyAtRisk.map((c, i) => (
                  <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{c.id}</p>
                      <p className="text-[10px] text-slate-500 break-words overflow-hidden">
                        {c.reason || "Low engagement"}
                        {typeof c.inactive_days === "number"
                          ? ` • Inactive ${c.inactive_days} days`
                          : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0 ml-4">
                      <p className="text-sm font-black text-amber-400">
                        {Math.round(c.score * 100)}%
                      </p>
                      <p className="text-[9px] text-slate-600 uppercase font-bold">Risk</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Still At Risk Section */}
          {visibleStillAtRisk.length > 0 && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20">
              <div className="flex items-center gap-2 mb-3">
                <TrendingDown size={14} className="text-red-400" />
                <p className="text-red-400 text-xs font-black uppercase tracking-widest">
                  Still At Risk ({stillAtRiskCount})
                </p>
              </div>
              <div className="space-y-2">
                {visibleStillAtRisk.map((c, i) => (
                  <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{c.id}</p>
                      <p className="text-[10px] text-slate-500 break-words overflow-hidden">
                        {c.reason || "Low engagement"}
                        {typeof c.inactive_days === "number"
                          ? ` • Inactive ${c.inactive_days} days`
                          : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0 ml-4">
                      <p className="text-sm font-black text-red-400">
                        {Math.round(c.score * 100)}%
                      </p>
                      <p className="text-[9px] text-slate-600 uppercase font-bold">Risk</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* All good state */}
          {visibleWonBack.length > 0 && newlyAtRiskCount === 0 && stillAtRiskCount === 0 && (
            <div className="text-center py-6">
              <CheckCircle2 size={32} className="text-emerald-400 mx-auto mb-3" />
              <p className="text-emerald-400 font-bold text-sm">No customers at risk!</p>
              <p className="text-slate-600 text-xs mt-1">Your retention strategy is working 🎉</p>
            </div>
          )}

        </div>
      ) : (

        /* ── FLAT LIST MODE (first upload) ── */
        <div className="space-y-2">
          {visibleCustomers.length > 0 ? (
            visibleCustomers.map((c, i) => (
              <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{c.id}</p>
                  <p className="text-[10px] text-slate-500 break-words overflow-hidden">
                    {c.reason || "Low engagement"}
                    {typeof c.inactive_days === "number"
                      ? ` • Inactive ${c.inactive_days} days`
                      : ""}
                  </p>
                </div>
                <div className="text-right shrink-0 ml-4">
                  <p className="text-sm font-black text-red-400">
                    {Math.round(c.score * 100)}%
                  </p>
                  <p className="text-[9px] text-slate-600 uppercase font-bold">Risk</p>
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-600 text-center py-8">
              No high-risk customers detected
            </p>
          )}
        </div>
      )}
    </div>
  );
}
