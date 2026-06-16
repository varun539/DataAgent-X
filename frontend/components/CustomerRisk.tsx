"use client";

import { AlertTriangle, CheckCircle2, Sparkles, TrendingDown } from "lucide-react";

interface RiskCustomer {
  id: string;
  score: number;
  reason?: string;
  inactive_days?: number;
  status?: "new" | "still_at_risk" | "won_back";
}

export default function CustomerRisk({
  customers,
  wonBack = [],
  newlyAtRisk = [],
  stillAtRisk = [],
}: {
  customers: RiskCustomer[];
  wonBack?: RiskCustomer[];
  newlyAtRisk?: RiskCustomer[];
  stillAtRisk?: RiskCustomer[];
}) {
  // If we have comparison data use it, otherwise show all customers as flat list
  const hasComparison = newlyAtRisk.length > 0 || stillAtRisk.length > 0 || wonBack.length > 0;
  const totalAtRisk = hasComparison
    ? newlyAtRisk.length + stillAtRisk.length
    : customers?.length || 0;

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

          {/* Won Back Section */}
          {wonBack.length > 0 && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 size={14} className="text-emerald-400" />
                <p className="text-emerald-400 text-xs font-black uppercase tracking-widest">
                  Won Back! ({wonBack.length})
                </p>
              </div>
              <div className="space-y-2">
                {wonBack.map((c, i) => (
                  <div key={i} className="flex items-center justify-between py-2 border-b border-emerald-500/10 last:border-0">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{c.id}</p>
                      <p className="text-[10px] text-emerald-600">
                        Bought again after {c.inactive_days ? `${c.inactive_days} days` : "a long time"} 🎉
                      </p>
                    </div>
                    <span className="text-emerald-400 text-xs font-black ml-4 shrink-0">
                      Back ✓
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Newly At Risk Section */}
          {newlyAtRisk.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles size={14} className="text-amber-400" />
                <p className="text-amber-400 text-xs font-black uppercase tracking-widest">
                  Newly Flagged ({newlyAtRisk.length})
                </p>
              </div>
              <div className="space-y-2">
                {newlyAtRisk.map((c, i) => (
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
          {stillAtRisk.length > 0 && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20">
              <div className="flex items-center gap-2 mb-3">
                <TrendingDown size={14} className="text-red-400" />
                <p className="text-red-400 text-xs font-black uppercase tracking-widest">
                  Still At Risk ({stillAtRisk.length})
                </p>
              </div>
              <div className="space-y-2">
                {stillAtRisk.map((c, i) => (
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
          {wonBack.length > 0 && newlyAtRisk.length === 0 && stillAtRisk.length === 0 && (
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
          {customers?.length > 0 ? (
            customers.map((c, i) => (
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
