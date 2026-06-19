"use client";

import { FileText, LogOut, Sparkles, TrendingUp, AlertTriangle, RefreshCw, ChevronRight } from "lucide-react";
import Link from "next/link";

interface ReportMeta {
  id: string;
  shop: string;
  report_type?: string;
  created_at: string;
  forecast?: number;
  currency?: string; 
  health_score?: number;
  repeat_rate?: number;
  high_risk_customers?: number;
  ai_summary?: string;
  has_alerts?: boolean;
}

interface ReportsSidebarProps {
  reports: ReportMeta[];
  selectedReport: any;
  openReport: (id: string) => Promise<void>;
  hasConnectedStore: boolean;
  handleLogout: () => void;
}

export default function ReportsSidebar({
  reports,
  selectedReport,
  openReport,
  hasConnectedStore,
  handleLogout,
}: ReportsSidebarProps) {

  const fmtDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString("en-IN", {
        day: "numeric", month: "short", year: "numeric",
      });
    } catch {
      return iso;
    }
  };
// ✅ Fix — accept currency as parameter
  const fmtCurrency = (v: number, currency: string = "$") =>
    v >= 1000000 ? `${currency}${(v / 1000000).toFixed(1)}M`
    : v >= 1000  ? `${currency}${(v / 1000).toFixed(0)}k`
    : `${currency}${v.toFixed(0)}`;
    

  return (
    <aside className="hidden lg:flex w-68 xl:w-72 border-r border-white/[0.05] flex-col bg-[#07070f] flex-shrink-0 h-screen">

      {/* ── LOGO ── */}
      <div className="p-5 border-b border-white/[0.05] flex-shrink-0">
	<Link href="/" className="flex items-center gap-3 cursor-pointer hover:opacity-80 transition-opacity">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 flex-shrink-0">
            <Sparkles size={18} className="text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-black tracking-tight text-white leading-none">DataAgent X</h1>
            <p className="text-[10px] text-slate-500 mt-0.5 font-medium">AI Commerce Intelligence</p>
          </div>
        </Link>

      </div>

      {/* ── STATUS BADGES ── */}
      <div className="px-4 pt-4 space-y-2 flex-shrink-0">
        <div className="p-3 rounded-xl bg-indigo-500/5 border border-indigo-500/10">
          <p className="text-[10px] uppercase tracking-widest font-bold text-indigo-400 mb-1">AI Memory</p>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            History updates automatically after every sync.
          </p>
        </div>

        {hasConnectedStore && (
          <div className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/10 flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-emerald-400">Auto-Sync Active</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Shopify syncing automatically</p>
            </div>
          </div>
        )}
      </div>

      {/* ── REPORTS LIST ── */}
      <div className="flex-1 overflow-y-auto px-4 pt-5 pb-2 min-h-0">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[10px] uppercase tracking-[3px] text-slate-500 font-bold">Reports</h2>
          <span className="text-[10px] text-slate-600 font-mono">{reports.length}</span>
        </div>

        {/* Empty state */}
        {reports.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mb-3">
              <FileText size={20} className="text-slate-600" />
            </div>
            <p className="text-xs text-slate-500 font-medium">No reports yet</p>
            <p className="text-[10px] text-slate-600 mt-1">
              {hasConnectedStore ? "Sync your store to generate a report" : "Upload a CSV or connect Shopify"}
            </p>
          </div>
        )}

        {/* Report cards */}
        <div className="space-y-2">
          {reports.map((r) => {
            const isActive = selectedReport?.session_id === r.id || (selectedReport as any)?.id === r.id;
            const hasAlerts = r.has_alerts || (r.high_risk_customers ?? 0) > 0;
            const isShopify = r.report_type === "shopify_auto";

            return (
              <button
                key={r.id}
                onClick={() => openReport(r.id)}
                className={`
                  w-full text-left p-3.5 rounded-2xl border transition-all duration-200 group
                  ${isActive
                    ? "bg-indigo-500/10 border-indigo-500/25 shadow-sm shadow-indigo-500/10"
                    : "bg-white/[0.02] border-white/[0.04] hover:bg-white/[0.04] hover:border-white/[0.08]"
                  }
                `}
              >
                {/* Header row */}
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileText
                      size={12}
                      className={isActive ? "text-indigo-400 flex-shrink-0" : "text-slate-600 flex-shrink-0 group-hover:text-slate-400"}
                    />
                    <span className="text-[11px] font-semibold text-slate-300 truncate">
                      {fmtDate(r.created_at)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {hasAlerts && <AlertTriangle size={10} className="text-amber-400" />}
                    {isShopify && <RefreshCw size={10} className="text-indigo-400" />}
                    <ChevronRight
                      size={12}
                      className={`transition-transform ${isActive ? "text-indigo-400 rotate-90" : "text-slate-600 group-hover:text-slate-400"}`}
                    />
                  </div>
                </div>

                {/* Shop name */}
                <p className="text-[10px] text-slate-500 truncate mb-2.5 pl-0.5">
                  {r.shop === "upload" ? "📄 CSV Upload" : `🛍️ ${r.shop}`}
                </p>

                {/* KPI preview row */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="bg-white/[0.02] rounded-lg px-2 py-1.5 text-center">
                    <TrendingUp size={8} className="text-emerald-400 mx-auto mb-0.5" />
                    <p className="text-[9px] text-slate-600 font-medium leading-none mb-0.5">Revenue</p>
                    <p className="text-[10px] font-black text-emerald-400 leading-none">
                      {r.forecast ? fmtCurrency(r.forecast, r.currency || "$") : "—"}
                    </p>
                  </div>

                  <div className="bg-white/[0.02] rounded-lg px-2 py-1.5 text-center">
                    <span className="text-[8px] block mb-0.5">❤️</span>
                    <p className="text-[9px] text-slate-600 font-medium leading-none mb-0.5">Health</p>
                    <p className={`text-[10px] font-black leading-none ${
                      (r.health_score ?? 0) >= 75 ? "text-emerald-400"
                      : (r.health_score ?? 0) >= 50 ? "text-amber-400"
                      : "text-red-400"
                    }`}>
                      {r.health_score ? `${r.health_score}%` : "—"}
                    </p>
                  </div>

                  <div className="bg-white/[0.02] rounded-lg px-2 py-1.5 text-center">
                    <AlertTriangle size={8} className={`mx-auto mb-0.5 ${hasAlerts ? "text-red-400" : "text-slate-600"}`} />
                    <p className="text-[9px] text-slate-600 font-medium leading-none mb-0.5">At Risk</p>
                    <p className={`text-[10px] font-black leading-none ${hasAlerts ? "text-red-400" : "text-slate-500"}`}>
                      {r.high_risk_customers ?? 0}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── FOOTER ── */}
      <div className="p-4 border-t border-white/[0.05] flex-shrink-0">
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.02] border border-white/[0.05] hover:bg-red-500/10 hover:border-red-500/20 transition-all text-sm text-slate-400 hover:text-red-400"
        >
          <LogOut size={14} />
          <span className="text-xs font-semibold">Sign Out</span>
        </button>
      </div>

    </aside>
  );
}
