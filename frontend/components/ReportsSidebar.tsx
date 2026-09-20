
"use client";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ChevronRight,
  FileBarChart2,
  LogOut,
  RefreshCw,
  Store,
  Lock,
} from "lucide-react";
import Link from "next/link";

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
  reportsLocked?: boolean;
  onUpgradeClick?: () => void;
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

function reportDisplayName(report: ReportMeta) {
  const shop = String(report.shop || "").trim();

  if (!shop || shop.toLowerCase() === "upload") {
    return "CSV Upload";
  }

  return shop;
}

function reportTypeName(report: ReportMeta) {
  const type = String(report.report_type || "").trim();

  if (!type || type.toLowerCase() === "csv_upload") {
    return "CSV Analysis";
  }

  return type
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getReportTheme(health?: number, index = 0) {
  const score = typeof health === "number" ? Number(health) : null;

  if (score !== null && score >= 90) {
    return {
      card: "bg-emerald-500/[0.055] border-emerald-400/15 hover:border-emerald-400/30",
      selected: "bg-emerald-500/[0.11] border-emerald-400/35",
      accent: "bg-emerald-400",
      iconBg: "bg-emerald-400/10 border-emerald-400/15",
      icon: "text-emerald-300",
      healthBg: "bg-emerald-400/10 border-emerald-400/15",
      healthText: "text-emerald-300",
      dateText: "text-emerald-100/45",
    };
  }

  if (score !== null && score >= 75) {
    return {
      card: "bg-cyan-500/[0.05] border-cyan-400/15 hover:border-cyan-400/30",
      selected: "bg-cyan-500/[0.10] border-cyan-400/35",
      accent: "bg-cyan-400",
      iconBg: "bg-cyan-400/10 border-cyan-400/15",
      icon: "text-cyan-300",
      healthBg: "bg-cyan-400/10 border-cyan-400/15",
      healthText: "text-cyan-300",
      dateText: "text-cyan-100/45",
    };
  }

  if (score !== null) {
    return {
      card: "bg-amber-500/[0.055] border-amber-400/15 hover:border-amber-400/30",
      selected: "bg-amber-500/[0.10] border-amber-400/35",
      accent: "bg-amber-400",
      iconBg: "bg-amber-400/10 border-amber-400/15",
      icon: "text-amber-300",
      healthBg: "bg-amber-400/10 border-amber-400/15",
      healthText: "text-amber-300",
      dateText: "text-amber-100/45",
    };
  }

  // Keep cards visually varied even when an old report has no health score.
  const fallbackThemes = [
    {
      card: "bg-violet-500/[0.05] border-violet-400/15 hover:border-violet-400/30",
      selected: "bg-violet-500/[0.10] border-violet-400/35",
      accent: "bg-violet-400",
      iconBg: "bg-violet-400/10 border-violet-400/15",
      icon: "text-violet-300",
      healthBg: "bg-violet-400/10 border-violet-400/15",
      healthText: "text-violet-300",
      dateText: "text-violet-100/45",
    },
    {
      card: "bg-fuchsia-500/[0.05] border-fuchsia-400/15 hover:border-fuchsia-400/30",
      selected: "bg-fuchsia-500/[0.10] border-fuchsia-400/35",
      accent: "bg-fuchsia-400",
      iconBg: "bg-fuchsia-400/10 border-fuchsia-400/15",
      icon: "text-fuchsia-300",
      healthBg: "bg-fuchsia-400/10 border-fuchsia-400/15",
      healthText: "text-fuchsia-300",
      dateText: "text-fuchsia-100/45",
    },
    {
      card: "bg-indigo-500/[0.05] border-indigo-400/15 hover:border-indigo-400/30",
      selected: "bg-indigo-500/[0.10] border-indigo-400/35",
      accent: "bg-indigo-400",
      iconBg: "bg-indigo-400/10 border-indigo-400/15",
      icon: "text-indigo-300",
      healthBg: "bg-indigo-400/10 border-indigo-400/15",
      healthText: "text-indigo-300",
      dateText: "text-indigo-100/45",
    },
  ];

  return fallbackThemes[index % fallbackThemes.length];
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
  reportsLocked = false,
  onUpgradeClick,
}: ReportsSidebarProps) {
  return (
    <aside className="relative z-40 hidden lg:flex w-[290px] shrink-0 h-screen flex-col bg-[#090910] border-r border-white/[0.06]">
      {/* Header */}
      <div className="px-5 pt-5 pb-4 border-b border-white/[0.06]">
        <div className="flex items-center justify-between gap-3">
          {/* Brand = go back out of Reports/dashboard */}
          <Link
            href="/"
            aria-label="Go to DataAgent X home"
            className="min-w-0 flex items-center gap-2 rounded-xl -ml-2 px-2 py-1.5 hover:bg-white/[0.04] transition-colors group"
          >
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center group-hover:bg-indigo-500/15 group-hover:border-indigo-400/30 transition-colors">
              <FileBarChart2 size={16} className="text-indigo-400 group-hover:text-indigo-300" />
            </div>

            <div className="min-w-0">
              <h2 className="text-sm font-black text-white truncate group-hover:text-indigo-100 transition-colors">
                DataAgent X
              </h2>
              <p className="text-[10px] text-slate-600 uppercase tracking-widest font-bold">
                Reports
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            aria-label="Log out"
            className="shrink-0 p-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-slate-500 hover:text-red-400 hover:bg-red-500/[0.06] hover:border-red-500/25 transition-colors"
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
              {reportsLocked
                ? "Locked · Trial ended"
                : reportsLoading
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
        {reportsLocked ? (
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 text-center mt-1">
            <div className="w-11 h-11 mx-auto rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mb-3">
              <Lock size={17} className="text-slate-500" />
            </div>

            <p className="text-xs font-black text-white">
              Reports are locked
            </p>

            <p className="text-[11px] leading-relaxed text-slate-600 mt-1.5">
              Your 7-day free trial has ended. Upgrade to view saved reports.
            </p>

            {onUpgradeClick && (
              <button
                type="button"
                onClick={onUpgradeClick}
                className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-[11px] font-black text-white transition-colors"
              >
                Upgrade plan
                <ChevronRight size={12} />
              </button>
            )}
          </div>
        ) : (
          <>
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

        {/* Explicit error state */}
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
          <div className="space-y-2.5">
            {reports.map((report, index) => {
              const isSelected =
                selectedReport?.session_id === report.id ||
                (selectedReport as any)?.id === report.id;

              const theme = getReportTheme(report.health_score, index);

              return (
                <motion.button
                  key={report.id}
                  type="button"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.15,
                    delay: Math.min(index, 8) * 0.02,
                  }}
                  onClick={() => {
                    // Fail closed: a locked sidebar must never open a report.
                    if (reportsLocked || !report.id) return;
                    openReport(report.id);
                  }}
                  disabled={reportsLocked || !report.id}
                  aria-disabled={reportsLocked || !report.id}
                  className={`relative w-full overflow-hidden text-left rounded-2xl border p-3.5 transition-all group ${
                    reportsLocked ? "opacity-50 cursor-not-allowed" : ""
                  } ${isSelected ? theme.selected : theme.card}`}
                >
                  {/* Colored report accent */}
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-3 bottom-3 w-0.5 rounded-full ${theme.accent}`}
                  />

                  <div className="flex items-start justify-between gap-3 pl-1">
                    <div className="min-w-0 flex items-start gap-2.5">
                      <div
                        className={`mt-0.5 w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${theme.iconBg}`}
                      >
                        <FileBarChart2 size={13} className={theme.icon} />
                      </div>

                      <div className="min-w-0">
                        <p
                          className={`text-xs font-bold truncate ${
                            isSelected ? "text-white" : "text-slate-200"
                          }`}
                        >
                          {reportDisplayName(report)}
                        </p>

                        <p className="text-[10px] text-slate-500 mt-1 truncate">
                          {reportTypeName(report)}
                        </p>
                      </div>
                    </div>

                    <ChevronRight
                      size={13}
                      className={`mt-1 shrink-0 transition-transform ${
                        isSelected
                          ? `${theme.icon} translate-x-0.5`
                          : "text-slate-700 group-hover:text-slate-400"
                      }`}
                    />
                  </div>

                  <div className="mt-3.5 pl-1 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`text-[10px] ${theme.dateText} truncate`}>
                        {formatReportDate(report.created_at)}
                      </span>
                      <span className="text-slate-800">·</span>
                      <span className="text-[10px] text-slate-600">
                        {formatReportTime(report.created_at)}
                      </span>
                    </div>

                    {typeof report.health_score === "number" && (
                      <span
                        className={`shrink-0 px-2 py-1 rounded-lg border text-[9px] font-black tabular-nums ${theme.healthBg} ${theme.healthText}`}
                      >
                        {Number(report.health_score).toFixed(0)} health
                      </span>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-white/[0.06] p-4">
        <div className="flex items-center gap-2 text-[10px] text-slate-700">
          <Store size={12} />
          <span className="truncate">
            {hasConnectedStore
              ? "Shopify connected"
              : "No Shopify store connected"}
          </span>
        </div>
      </div>
    </aside>
  );
}
