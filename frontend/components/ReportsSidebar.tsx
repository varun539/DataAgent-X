"use client";

import { motion } from "framer-motion";
import {
  AlertCircle,
  ChevronRight,
  FileBarChart2,
  LogOut,
  RefreshCw,
  Store,
} from "lucide-react";

interface ReportMeta {
  id: string;
  shop: string;
  report_type?: string;
  created_at: string;
  forecast?: number;
  health_score?: number;
  repeat_rate?: number;
  high_risk_customers?: number;
  ai_summary?: string;
}

interface AnalysisResult {
  session_id?: string;
  ai_summary?: string;
  [key: string]: any;
}

interface ReportsSidebarProps {
  reports: ReportMeta[];
  reportsLoading?: boolean;
  reportsError?: string;
  onRetryReports?: () => void;
  selectedReport: AnalysisResult | null;
  openReport: (reportId: string) => void;
  hasConnectedStore: boolean;
  handleLogout: () => void;
}

function formatReportDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatReportTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ReportsSidebar({
  reports,
  reportsLoading = false,
  reportsError = "",
  onRetryReports,
  selectedReport,
  openReport,
  hasConnectedStore,
  handleLogout,
}: ReportsSidebarProps) {
  return (
    <aside className="relative z-40 hidden lg:flex w-[290px] shrink-0 h-screen flex-col bg-[#090910] border-r border-white/[0.06]">
      {/* Header */}
      <div className="px-5 pt-5 pb-4 border-b border-white/[0.06]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                <FileBarChart2 size={16} className="text-indigo-400" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-black text-white truncate">
                  DataAgent X
                </h2>
                <p className="text-[10px] text-slate-600 uppercase tracking-widest font-bold">
                  Reports
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-slate-500 hover:text-red-400 hover:border-red-500/20 transition-colors"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>

      {/* Report heading */}
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-widest font-black text-slate-500">
              Report History
            </p>
            <p className="text-[11px] text-slate-700 mt-1">
              {reportsLoading
                ? "Refreshing..."
                : reports.length > 0
                  ? `${reports.length} recent report${reports.length === 1 ? "" : "s"}`
                  : "Your analyses appear here"}
            </p>
          </div>

          {reportsLoading && (
            <RefreshCw size={13} className="text-indigo-400 animate-spin" />
          )}
        </div>
      </div>

      {/* Report list */}
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {/* Explicit loading state */}
        {reportsLoading && reports.length === 0 && (
          <div className="space-y-2 py-2">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="rounded-2xl border border-white/[0.05] bg-white/[0.02] p-4 animate-pulse"
              >
                <div className="h-3 w-28 bg-white/[0.06] rounded mb-3" />
                <div className="h-2.5 w-20 bg-white/[0.04] rounded mb-2" />
                <div className="h-2.5 w-32 bg-white/[0.04] rounded" />
              </div>
            ))}
          </div>
        )}

        {/* Explicit error state.
            Existing reports stay visible if a background refresh failed. */}
        {!reportsLoading && reportsError && reports.length === 0 && (
          <div className="rounded-2xl border border-red-500/15 bg-red-500/[0.05] p-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 w-8 h-8 rounded-xl bg-red-500/10 border border-red-500/15 flex items-center justify-center shrink-0">
                <AlertCircle size={15} className="text-red-400" />
              </div>

              <div className="min-w-0">
                <p className="text-xs font-bold text-red-300">
                  Unable to load reports
                </p>
                <p className="text-[11px] leading-relaxed text-slate-500 mt-1">
                  The report service did not respond correctly. Your reports
                  are safe — try again.
                </p>

                <button
                  type="button"
                  onClick={onRetryReports}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-[11px] font-bold text-slate-300 hover:text-white hover:bg-white/[0.09] transition-colors"
                >
                  <RefreshCw size={11} />
                  Retry
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Background refresh failed but old reports are still available. */}
        {!reportsLoading && reportsError && reports.length > 0 && (
          <div className="mb-3 rounded-xl border border-amber-500/15 bg-amber-500/[0.04] px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle size={12} className="text-amber-400 shrink-0" />
                <p className="text-[10px] text-amber-300 truncate">
                  Refresh failed. Showing saved reports.
                </p>
              </div>

              <button
                type="button"
                onClick={onRetryReports}
                className="shrink-0 text-[10px] font-bold text-amber-300 hover:text-white"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Real empty state — only after a successful load. */}
        {!reportsLoading && !reportsError && reports.length === 0 && (
          <div className="rounded-2xl border border-white/[0.05] bg-white/[0.02] p-5 text-center mt-1">
            <div className="w-10 h-10 mx-auto rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mb-3">
              <FileBarChart2 size={17} className="text-slate-600" />
            </div>

            <p className="text-xs font-bold text-slate-400">
              No reports yet
            </p>

            <p className="text-[11px] leading-relaxed text-slate-600 mt-1.5">
              {hasConnectedStore
                ? "Sync your store to generate a report."
                : "Upload a CSV or connect Shopify to generate your first report."}
            </p>
          </div>
        )}

        {/* Report cards */}
        {reports.length > 0 && (
          <div className="space-y-2">
            {reports.map((report, index) => {
              const isSelected =
                selectedReport?.session_id === report.id ||
                (selectedReport as any)?.id === report.id;

              return (
                <motion.button
                  key={report.id}
                  type="button"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.15, delay: Math.min(index, 8) * 0.02 }}
                  onClick={() => openReport(report.id)}
                  className={`w-full text-left rounded-2xl border p-3.5 transition-all group ${
                    isSelected
                      ? "bg-indigo-500/[0.09] border-indigo-500/25"
                      : "bg-white/[0.02] border-white/[0.05] hover:bg-white/[0.04] hover:border-white/[0.09]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-bold truncate ${
                          isSelected ? "text-white" : "text-slate-300"
                        }`}
                      >
                        {report.shop || "CSV Analysis"}
                      </p>

                      <p className="text-[10px] text-slate-600 mt-1 truncate">
                        {report.report_type || "Revenue Analysis"}
                      </p>
                    </div>

                    <ChevronRight
                      size={13}
                      className={`mt-0.5 shrink-0 transition-transform ${
                        isSelected
                          ? "text-indigo-400 translate-x-0.5"
                          : "text-slate-700 group-hover:text-slate-500"
                      }`}
                    />
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] text-slate-600 truncate">
                        {formatReportDate(report.created_at)}
                      </span>
                      <span className="text-slate-800">·</span>
                      <span className="text-[10px] text-slate-700">
                        {formatReportTime(report.created_at)}
                      </span>
                    </div>

                    {typeof report.health_score === "number" && (
                      <span className="text-[10px] font-black text-slate-500 tabular-nums">
                        {Number(report.health_score).toFixed(0)} health
                      </span>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-white/[0.06] p-4">
        <div className="flex items-center gap-2 text-[10px] text-slate-700">
          <Store size={12} />
          <span className="truncate">
            {hasConnectedStore ? "Shopify connected" : "No Shopify store connected"}
          </span>
        </div>
      </div>
    </aside>
  );
}
