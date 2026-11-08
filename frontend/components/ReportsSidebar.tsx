"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ChevronRight,
  FileBarChart2,
  LogOut,
  Lock,
  RefreshCw,
  Store,
  X,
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
  id?: string;
  session_id?: string;
  ai_summary?: string;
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

// Health colors follow the same thresholds as the dashboard:
// 75+ healthy, 50-74 moderate, below 50 critical. Violet is reserved for AI-written
// content, so reports without a health score stay neutral.
function getReportTheme(health?: number) {
  const score = typeof health === "number" ? Number(health) : null;

  if (score !== null && score >= 75) {
    return {
      card: "bg-emerald-500/[0.05] border-emerald-400/15 hover:border-emerald-400/30",
      selected: "bg-emerald-500/[0.11] border-emerald-400/35",
      accent: "bg-emerald-400",
      iconBg: "bg-emerald-400/10 border-emerald-400/15",
      icon: "text-emerald-300",
      healthBg: "bg-emerald-400/10 border-emerald-400/15",
      healthText: "text-emerald-300",
      dateText: "text-emerald-100/50",
    };
  }

  if (score !== null && score >= 50) {
    return {
      card: "bg-amber-500/[0.05] border-amber-400/15 hover:border-amber-400/30",
      selected: "bg-amber-500/[0.10] border-amber-400/35",
      accent: "bg-amber-400",
      iconBg: "bg-amber-400/10 border-amber-400/15",
      icon: "text-amber-300",
      healthBg: "bg-amber-400/10 border-amber-400/15",
      healthText: "text-amber-300",
      dateText: "text-amber-100/50",
    };
  }

  if (score !== null) {
    return {
      card: "bg-red-500/[0.05] border-red-400/15 hover:border-red-400/30",
      selected: "bg-red-500/[0.10] border-red-400/35",
      accent: "bg-red-400",
      iconBg: "bg-red-400/10 border-red-400/15",
      icon: "text-red-300",
      healthBg: "bg-red-400/10 border-red-400/15",
      healthText: "text-red-300",
      dateText: "text-red-100/50",
    };
  }

  return {
    card: "bg-white/[0.025] border-white/[0.07] hover:border-white/[0.14]",
    selected: "bg-white/[0.06] border-white/[0.18]",
    accent: "bg-slate-500",
    iconBg: "bg-white/[0.04] border-white/[0.08]",
    icon: "text-slate-300",
    healthBg: "bg-white/[0.04] border-white/[0.08]",
    healthText: "text-slate-300",
    dateText: "text-slate-500",
  };
}

// ─────────────────────────────────────────────
// PANEL (shared by the desktop sidebar and the mobile drawer)
// ─────────────────────────────────────────────
function ReportsPanel({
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
  onPicked,
}: ReportsSidebarProps & { onPicked?: () => void }) {
  return (
    <>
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
              <FileBarChart2 size={16} className="text-indigo-400 group-hover:text-indigo-300" aria-hidden="true" />
            </div>

            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white truncate group-hover:text-indigo-100 transition-colors">
                DataAgent X
              </h2>
              <p className="text-[11px] text-slate-500">Reports</p>
            </div>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            aria-label="Log out"
            className="shrink-0 p-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-slate-500 hover:text-red-400 hover:bg-red-500/[0.06] hover:border-red-500/25 transition-colors"
          >
            <LogOut size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Report heading */}
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-300">
              Report history
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5" aria-live="polite">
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
            <RefreshCw size={13} className="text-indigo-400 animate-spin" aria-hidden="true" />
          )}
        </div>
      </div>

      {/* Report list */}
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {reportsLocked ? (
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 text-center mt-1">
            <div className="w-11 h-11 mx-auto rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mb-3">
              <Lock size={17} className="text-slate-400" aria-hidden="true" />
            </div>

            <p className="text-xs font-bold text-white">
              Reports are locked
            </p>

            <p className="text-[11px] leading-relaxed text-slate-500 mt-1.5">
              Your 7-day free trial has ended. Upgrade to view saved reports.
            </p>

            {onUpgradeClick && (
              <button
                type="button"
                onClick={onUpgradeClick}
                className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-[11px] font-bold text-white transition-colors"
              >
                Upgrade plan
                <ChevronRight size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Explicit loading state */}
            {reportsLoading && reports.length === 0 && (
              <div className="space-y-2 py-2" aria-busy="true" aria-label="Loading reports">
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
                    <AlertCircle size={15} className="text-red-400" aria-hidden="true" />
                  </div>

                  <div className="min-w-0">
                    <p className="text-xs font-bold text-red-300">
                      Unable to load reports
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-400 mt-1">
                      The report service did not respond correctly. Your reports
                      are safe, so try again.
                    </p>

                    <button
                      type="button"
                      onClick={onRetryReports}
                      className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-[11px] font-bold text-slate-300 hover:text-white hover:bg-white/[0.09] transition-colors"
                    >
                      <RefreshCw size={11} aria-hidden="true" />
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
                    <AlertCircle size={12} className="text-amber-400 shrink-0" aria-hidden="true" />
                    <p className="text-[11px] text-amber-300 truncate">
                      Refresh failed. Showing saved reports.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onRetryReports}
                    className="shrink-0 text-[11px] font-bold text-amber-300 hover:text-white"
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
                  <FileBarChart2 size={17} className="text-slate-500" aria-hidden="true" />
                </div>

                <p className="text-xs font-bold text-slate-300">
                  No reports yet
                </p>

                <p className="text-[11px] leading-relaxed text-slate-500 mt-1.5">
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
                    selectedReport?.id === report.id;

                  const theme = getReportTheme(report.health_score);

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
                        onPicked?.();
                      }}
                      disabled={reportsLocked || !report.id}
                      aria-disabled={reportsLocked || !report.id}
                      aria-current={isSelected ? "true" : undefined}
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
                            <FileBarChart2 size={13} className={theme.icon} aria-hidden="true" />
                          </div>

                          <div className="min-w-0">
                            <p
                              className={`text-xs font-bold truncate ${
                                isSelected ? "text-white" : "text-slate-200"
                              }`}
                            >
                              {reportDisplayName(report)}
                            </p>

                            <p className="text-[11px] text-slate-500 mt-1 truncate">
                              {reportTypeName(report)}
                            </p>
                          </div>
                        </div>

                        <ChevronRight
                          size={13}
                          aria-hidden="true"
                          className={`mt-1 shrink-0 transition-transform ${
                            isSelected
                              ? `${theme.icon} translate-x-0.5`
                              : "text-slate-600 group-hover:text-slate-400"
                          }`}
                        />
                      </div>

                      <div className="mt-3.5 pl-1 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`text-[11px] ${theme.dateText} truncate`}>
                            {formatReportDate(report.created_at)}
                          </span>
                          <span className="text-slate-700" aria-hidden="true">·</span>
                          <span className="text-[11px] text-slate-500">
                            {formatReportTime(report.created_at)}
                          </span>
                        </div>

                        {typeof report.health_score === "number" && (
                          <span
                            className={`shrink-0 px-2 py-1 rounded-lg border text-[10px] font-bold tabular-nums ${theme.healthBg} ${theme.healthText}`}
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
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <Store size={12} aria-hidden="true" />
          <span className="truncate">
            {hasConnectedStore
              ? "Shopify connected"
              : "No Shopify store connected"}
          </span>
        </div>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────
// SIDEBAR (desktop) + DRAWER (mobile / tablet)
// ─────────────────────────────────────────────
export default function ReportsSidebar(props: ReportsSidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const count = props.reportsLocked ? 0 : props.reports.length;

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="relative z-40 hidden lg:flex w-[290px] shrink-0 h-screen flex-col bg-[#090E1A] border-r border-white/[0.06]">
        <ReportsPanel {...props} />
      </aside>

      {/* Mobile / tablet: floating button + drawer */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Open report history"
        aria-haspopup="dialog"
        className="lg:hidden fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-[#0E1424]/95 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-black/50 backdrop-blur"
      >
        <FileBarChart2 size={14} className="text-indigo-300" aria-hidden="true" />
        Reports
        {count > 0 && (
          <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-200">
            {count}
          </span>
        )}
      </button>

      <AnimatePresence>
        {mobileOpen && (
          <div
            className="lg:hidden fixed inset-0 z-[70]"
            role="dialog"
            aria-modal="true"
            aria-label="Report history"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.15 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />

            <motion.aside
              initial={{ x: reduce ? 0 : "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: reduce ? 0 : "-100%" }}
              transition={{ duration: reduce ? 0 : 0.22, ease: "easeOut" }}
              className="absolute inset-y-0 left-0 flex w-[88%] max-w-[320px] flex-col bg-[#090E1A] border-r border-white/[0.08]"
            >
              <div className="flex items-center justify-between px-4 pt-3">
                <span className="text-[11px] font-semibold text-slate-500">
                  Menu
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close report history"
                  autoFocus
                  className="rounded-lg border border-white/[0.08] bg-white/[0.04] p-1.5 text-slate-300 hover:text-white"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>

              <ReportsPanel {...props} onPicked={() => setMobileOpen(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}