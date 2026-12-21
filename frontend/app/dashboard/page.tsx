"use client";
import {
  useEffect, useState, useRef,
  type ChangeEvent, type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";

import AICopilot from "@/components/AICopilot";
import VipCustomers from "@/components/VipCustomers";
import ExecutiveSummary from "@/components/ExecutiveSummary";
import RevenueOperatorCards from "@/components/RevenueOperatorCards";
import Discoveries from "@/components/Discoveries";
import ReportsSidebar from "@/components/ReportsSidebar";
import MoneyLeaks from "@/components/MoneyLeaks";
import CustomerRisk from "@/components/CustomerRisk";
import ForecastChart from "@/components/ForecastChart";
import DownloadReport from "@/components/DownloadReport";
import UpgradeModal from "@/components/UpgradeModal";

import {
  AlertTriangle, ChevronRight, Download, Loader2,
  Play, RefreshCw, Store, TrendingUp, UploadCloud,
  Zap, Activity, LogOut, Lock,
  type LucideIcon,
} from "lucide-react";

import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { SAMPLE_STORE_CSV } from "@/lib/sampleStoreData";




// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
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

interface DashboardRiskCustomer {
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

function toFiniteNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toSafeCount(value: unknown, fallback = 0): number {
  return Math.max(0, Math.floor(toFiniteNumber(value, fallback)));
}

function getUnknownErrorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return undefined;
  }
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" ? status : undefined;
}

function getUnknownErrorName(error: unknown): string {
  if (typeof error !== "object" || error === null || !("name" in error)) {
    return "";
  }
  const name = (error as { name?: unknown }).name;
  return typeof name === "string" ? name : "";
}

function getUnknownErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error !== "object" || error === null || !("message" in error)) {
    return "";
  }
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" ? message : "";
}


interface UsageResponse {
  plan?: string | null;
  product_locked?: boolean;
  trial_expired?: boolean;
  trial?: boolean;
  trial_ends_at?: string | null;
  server_now?: string | null;
  trial_days_left?: number | string | null;
  plan_features?: Record<string, boolean>;
}

interface AnalysisResult {
  id?: string;
  currency?: string;
  revenue?: {
    currency?: string;
    product_breakdown?: Array<{
      category?: string;
      product?: string;
      total_revenue?: number;
      orders?: number;
    }>;
  };
  session_id?: string;
  ai_summary?: string;
  forecast?: number[];
  forecast_upper?: number[];
  forecast_lower?: number[];
  forecast_dates?: string[];
  forecast_growth?: number;
  forecast_confidence?: "high" | "medium" | "low";
  monthly_revenue_forecast?: number;
  average_order_value?: number;
  predicted_churn_risk?: number;
  repeat_customer_rate?: number;
  customer_health_score?: number;
  money_leaks?: Array<{ severity: string; title: string; message: string }>;
  customer_segments?: {
    risky: DashboardRiskCustomer[];
    loyal: Array<{ id: string; total_spend: number; orders: number; vip_score?: number }>;
  };
  feature_importance?: Array<[string, number] | { feature: string; importance: number }>;
  customers?: {
    total_high_risk?: number;
    high_risk_customers?: DashboardRiskCustomer[];
  };
  newly_at_risk?: DashboardRiskCustomer[];
  still_at_risk?: DashboardRiskCustomer[];
  won_back_customers?: DashboardRiskCustomer[];
  risk_comparison_totals?: RiskComparisonTotals;
  retention_metrics?: {
    repeat_customer_rate?: number;
    high_risk_customers?: number;
    vip_customers?: number;
    customer_health_score?: number;
  };
  metrics?: Record<string, unknown> | null;
}
// ─────────────────────────────────────────────
// DESIGN ATOMS
// ─────────────────────────────────────────────

function Card({ children, className = "", onClick }: {
  children: ReactNode; className?: string; onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`
        relative bg-[#0E1424] border border-white/[0.06]
        rounded-2xl p-6 overflow-hidden
        transition-all duration-300
        hover:border-white/[0.10] hover:shadow-xl hover:shadow-black/40
        ${onClick ? "cursor-pointer" : ""}
        ${className}
      `}
    >
      {/* Subtle inner glow top */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      {children}
    </div>
  );
}

function Badge({ children, color = "indigo" }: {
  children: ReactNode;
  color?: "indigo" | "red" | "amber" | "emerald" | "slate";
}) {
  const map: Record<string, string> = {
    indigo:  "bg-indigo-500/10 text-indigo-400 border-indigo-500/20",
    red:     "bg-red-500/10 text-red-400 border-red-500/20",
    amber:   "bg-amber-500/10 text-amber-400 border-amber-500/20",
    emerald: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    slate:   "bg-white/5 text-slate-400 border-white/10",
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] uppercase tracking-widest font-bold border ${map[color]}`}>
      {children}
    </span>
  );
}

// ─────────────────────────────────────────────
// SKELETON
// ─────────────────────────────────────────────
function Pulse({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse bg-white/[0.04] rounded-xl ${className}`} />;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading report">
      {/* briefing */}
      <Pulse className="h-64 w-full rounded-[22px]" />
      {/* discoveries */}
      <div className="space-y-3">
        <Pulse className="h-6 w-48" />
        <Pulse className="h-24 w-full rounded-xl" />
        <Pulse className="h-24 w-full rounded-xl" />
      </div>
      {/* kpi strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => <Pulse key={i} className="h-28 rounded-2xl" />)}
      </div>
      {/* chart + drivers */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Pulse className="xl:col-span-2 h-80 rounded-2xl" />
        <Pulse className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// KPI CARD
// ─────────────────────────────────────────────
function KpiCard({ label, value, prefix = "", suffix = "", icon: Icon, accentColor, sublabel, trend }: {
  label: string; value: string | number;
  prefix?: string; suffix?: string; icon: LucideIcon;
  accentColor: string; sublabel?: string; trend?: "up" | "down" | "neutral";
}) {
  const trendColor = trend === "up" ? "text-emerald-400" : trend === "down" ? "text-red-400" : "text-slate-500";
  return (
    <Card className="flex flex-col justify-between min-h-[112px] !p-4 group">
      <div className="flex items-center justify-between">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/[0.04] border border-white/[0.06]">
          <Icon size={16} className={accentColor} aria-hidden="true" />
        </div>
        {trend && (
          <ChevronRight
            size={14}
            aria-hidden="true"
            className={`${trendColor} ${trend === "up" ? "-rotate-45" : trend === "down" ? "rotate-45" : ""} transition-transform`}
          />
        )}
      </div>
      <div className="mt-3">
        <p className="text-slate-400 text-xs mb-0.5">{label}</p>
        <h3 className="text-2xl font-extrabold text-white tabular-nums tracking-tight">
          {prefix}{typeof value === "number" ? value.toLocaleString() : value}{suffix}
        </h3>
        {sublabel && <p className="text-[11px] text-slate-500 mt-0.5 leading-tight">{sublabel}</p>}
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────
// GROWTH DRIVERS
// ─────────────────────────────────────────────
function GrowthDrivers({ features }: { features: AnalysisResult["feature_importance"] }) {
  const items = (features || []).slice(0, 5);
  if (!items.length) return null;

  const colors = [
    "bg-indigo-500", "bg-violet-500", "bg-purple-500",
    "bg-fuchsia-500", "bg-pink-500",
  ];

  return (
    <Card>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h3 className="text-base font-bold text-white">Growth Drivers</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">Features with the strongest model importance</p>
        </div>
        <Badge color="indigo">Model-ranked</Badge>
      </div>
      <div className="space-y-4">
        {items.map((item, i) => {
          const rawName = Array.isArray(item) ? item[0] : item?.feature || "Unknown";
          const name = String(rawName || "Unknown");
          const rawImportance = Array.isArray(item)
            ? Number(item[1])
            : Number(item?.importance ?? 0);
          const pct = Number.isFinite(rawImportance)
            ? Math.min(100, Math.max(0, rawImportance * 100))
            : null;

          if (pct === null) return null;

          return (
            <div key={`${name}-${i}`}>
              <div className="flex justify-between items-center mb-1.5">
                <span className="text-[12px] text-slate-300 font-medium capitalize">
                  {name.replace(/_/g, " ")}
                </span>
                <span className="text-[12px] font-black text-white tabular-nums">{pct.toFixed(1)}%</span>
              </div>
              <div className="h-1.5 bg-white/5 rounded-full overflow-hidden" aria-hidden="true">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.8, delay: i * 0.1, ease: "easeOut" }}
                  className={`h-full ${colors[i]} rounded-full`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────
// COMPARISON PANEL
// ─────────────────────────────────────────────
function ComparePanel({ current, previous, currency }: { current: AnalysisResult; previous: AnalysisResult | null; currency: string; }) {
  if (!previous) {
    return (
      <Card className="flex flex-col items-center justify-center text-center py-12 min-h-[160px]">
        <Activity size={28} className="text-slate-700 mb-3" />
        <p className="text-slate-500 text-sm font-medium">Run one more analysis to unlock week-over-week comparison.</p>
      </Card>
    );
  }
  const metrics = [
    {
      label: "Revenue Forecast",
      curr: current.monthly_revenue_forecast ?? 0,
      prev: previous.monthly_revenue_forecast ?? 0,
      fmt: (v: number) => `${currency}${v.toLocaleString()}`,
      goodIfPositive: true,
    },
    {
      label: "Churn Risk",
      curr: current.predicted_churn_risk ?? 0,
      prev: previous.predicted_churn_risk ?? 0,
      fmt: (v: number) => `${v.toFixed(1)}%`,
      goodIfPositive: false,
    },
    {
      label: "Repeat Rate",
      curr: current.repeat_customer_rate ?? 0,
      prev: previous.repeat_customer_rate ?? 0,
      fmt: (v: number) => `${v.toFixed(1)}%`,
      goodIfPositive: true,
    },
  ];

  return (
    <Card>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h3 className="text-base font-bold text-white">Period Comparison</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">Current vs previous report</p>
        </div>
        <Badge color="slate">Trend View</Badge>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {metrics.map(({ label, curr, prev, fmt, goodIfPositive }) => {
          const delta = curr - prev;
          const isGood = goodIfPositive ? delta >= 0 : delta <= 0;
          const deltaColor = Math.abs(delta) < 0.01 ? "text-slate-500" : isGood ? "text-emerald-400" : "text-red-400";
          return (
            <div key={label} className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.04]">
              <p className="text-[10px] uppercase font-bold tracking-widest text-slate-500 mb-2">{label}</p>
              <p className="text-lg font-black text-white">{fmt(curr)}</p>
              <p className={`text-[11px] font-bold mt-1 ${deltaColor}`}>
                {delta >= 0 ? "+" : ""}{fmt(delta)}
              </p>
              <p className="text-[10px] text-slate-600 mt-0.5">
                from {fmt(prev)}
              </p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────
// EMPTY STATE
// ─────────────────────────────────────────────
function EmptyState({ onConnect, onFileSelect, onTrySample, hasStore }: {
  onConnect: () => void;
  onFileSelect: (e: ChangeEvent<HTMLInputElement>) => void;
  onTrySample?: () => void;
  hasStore: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4"
    >
      {/* Glow orb */}
      <div className="relative mb-8">
        <div className="absolute inset-0 bg-indigo-500/20 blur-3xl rounded-full scale-150" />
        <div className="relative w-20 h-20 bg-indigo-500/10 border border-indigo-500/20 rounded-3xl flex items-center justify-center">
          <TrendingUp size={36} className="text-indigo-400" />
        </div>
      </div>

      
      <h3 className="text-2xl font-black text-white mb-2">
        Start Your Analysis
      </h3>
        
      <p className="text-slate-400 text-sm max-w-sm mb-10 leading-relaxed">
        Connect your Shopify store or upload a CSV to unlock AI-powered revenue forecasting,
        churn detection, and executive insights.
      </p>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={onConnect}
          className="flex items-center gap-2 px-6 py-3 bg-white text-black font-black rounded-xl hover:scale-105 transition-transform text-sm"
        >
          <Store size={16} /> Connect Shopify
        </button>
        <label className="flex items-center gap-2 px-6 py-3 bg-white/5 border border-white/10 text-slate-300 font-bold rounded-xl hover:bg-white/8 transition-colors cursor-pointer text-sm">
          <UploadCloud size={16} /> Upload CSV
          <input type="file" accept=".csv" className="hidden" onChange={onFileSelect} />
        </label>
        {onTrySample && (
          <button
            type="button"
            onClick={onTrySample}
            className="flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white font-bold rounded-xl hover:scale-105 transition-transform text-sm"
          >
            <Play size={16} /> Try Sample Store Data
          </button>
        )}
      </div>

      {!hasStore && (
        <p className="text-xs text-slate-600 mt-8">
          First time? Connect a Shopify store to enable automatic syncing.
        </p>
      )}
    </motion.div>
  );
}
// ─────────────────────────────────────────────
// TRIAL EXPIRED PAYWALL
// ─────────────────────────────────────────────
function TrialExpiredWall({ onUpgradeClick }: { onUpgradeClick: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4"
    >
      <div className="relative mb-8">
        <div className="absolute inset-0 bg-red-500/15 blur-3xl rounded-full scale-150" />
        <div className="relative w-20 h-20 bg-white/[0.03] border border-white/10 rounded-3xl flex items-center justify-center">
          <Lock size={32} className="text-slate-400" />
        </div>
      </div>

      <h3 className="text-2xl font-black text-white mb-2">
        Your free trial has ended
      </h3>

      <p className="text-slate-400 text-sm max-w-sm mb-8 leading-relaxed">
        Your free access has ended. New analyses and saved report details are locked
        until you choose a paid plan.
      </p>

      <button
        onClick={onUpgradeClick}
        className="px-8 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm transition-all"
      >
        See plans — from $29/month →
      </button>

      <p className="text-[11px] text-slate-600 mt-5">
        Cancel anytime · Secure payment via Paddle
      </p>
    </motion.div>
  );
}


// ─────────────────────────────────────────────
// MAIN DASHBOARD
// ─────────────────────────────────────────────
export default function Dashboard() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const oauthError    = searchParams.get("error");
  const connected     = searchParams.get("connected");
  const connectedShop = searchParams.get("shop");
  const upgraded      = searchParams.get("upgraded") === "true";
  const upgradedPlan  = searchParams.get("plan") || "";
  
  const [checkingSession, setCheckingSession] = useState(true);
  const [user,             setUser]            = useState<User | null>(null);
  const [reports,          setReports]         = useState<ReportMeta[]>([]);
  const [reportsLoading,   setReportsLoading]  = useState(true);
  const [reportsError,     setReportsError]    = useState("");
  const [selectedReport,   setSelectedReport]  = useState<AnalysisResult | null>(null);
  const [comparisonReport, setComparisonReport]= useState<AnalysisResult | null>(null);
  const [file,             setFile]            = useState<File | null>(null);
  const [newAnalysisMode,  setNewAnalysisMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [reportOpenError,  setReportOpenError]  = useState("");
  const [billingActivating, setBillingActivating] = useState(false);
  const [billingActivationMessage, setBillingActivationMessage] = useState("");
  const [usageLoaded,      setUsageLoaded]      = useState(false);
  const [usageError,       setUsageError]       = useState("");
  const [syncing,          setSyncing]         = useState(false);
  const [syncMessage,      setSyncMessage]     = useState("");
  const [shopDomain,       setShopDomain]      = useState("");
  const [stores,           setStores]          = useState<Array<{ shop: string; last_sync_at: string | null }>>([]);
  const [analyzing,        setAnalyzing]       = useState(false);

  const API_BASE = (
    process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
  ).replace(/\/$/, "");
  const userId   = user?.id || "";
  const hasConnectedStore = stores.length > 0;

  // Derived KPIs
  const healthScore = toFiniteNumber(
    selectedReport?.customer_health_score ??
      selectedReport?.retention_metrics?.customer_health_score,
  );
  const repeatRate = toFiniteNumber(
    selectedReport?.repeat_customer_rate ??
      selectedReport?.retention_metrics?.repeat_customer_rate,
  );
  const churnRisk = toFiniteNumber(selectedReport?.predicted_churn_risk);
  const riskCount = toSafeCount(
    selectedReport?.customers?.total_high_risk ??
      selectedReport?.retention_metrics?.high_risk_customers ??
      selectedReport?.customer_segments?.risky?.length,
  );
  const forecastGrowth = toFiniteNumber(selectedReport?.forecast_growth);
  const rawForecastConfidence = selectedReport?.forecast_confidence;
  const forecastConf =
    rawForecastConfidence === "high" ||
    rawForecastConfidence === "medium" ||
    rawForecastConfidence === "low"
      ? rawForecastConfidence
      : "medium";
  const healthStatus     = healthScore >= 75 ? "Healthy" : healthScore >= 50 ? "Moderate Risk" : "Critical";
  const [userPlan,     setUserPlan]     = useState("free");
  const [showUpgrade,  setShowUpgrade]  = useState(false);
  const [copilotPrompt, setCopilotPrompt] = useState<{ id: number; text: string } | null>(null);
  const handleAskCopilot = (prompt: string) => {
    setCopilotPrompt({ id: Date.now(), text: prompt });
    document.getElementById("ai-copilot-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const currency =
    selectedReport?.revenue?.currency?.trim() ||
    selectedReport?.currency?.trim() ||
    "$";
  const [savedQA, setSavedQA] = useState<{question: string; answer: string}[]>([]);
  const [trialDaysLeft, setTrialDaysLeft] = useState<number | null>(null);
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [trialCountdown, setTrialCountdown] = useState<string | null>(null);
  const [trialExpired, setTrialExpired] = useState(false);
  const trialExpiryRefreshRef = useRef(false);
  const loadUsageRef = useRef<(uid: string) => Promise<void>>(
    async () => {}
  );
  const loadDashboardRef = useRef<(uid: string) => Promise<void>>(
    async () => {}
  );

  // Product access is granted only to a verified paid plan or an active trial
  // normalized by applyUsage(). Unknown/stale plan values remain locked.
  const hasProductAccess =
    usageLoaded &&
    !trialExpired &&
    (userPlan === "starter" || userPlan === "pro");

  // Shopify is a paid Pro-only capability. Active trial users receive
  // Pro-level analysis features, but must not be offered Shopify OAuth/sync.
  const shopifyProAccess =
    hasProductAccess &&
    userPlan === "pro" &&
    trialDaysLeft === null;

  // API helpers
  // Report-list requests are isolated from store/usage requests.
  // This prevents one slow endpoint from making the sidebar look empty.
  const reportsRequestIdRef = useRef(0);
  const reportsAbortRef = useRef<AbortController | null>(null);
  const openReportRequestIdRef = useRef(0);
  const openReportAbortRef = useRef<AbortController | null>(null);
  const openReportRef = useRef<(reportId: string, reportList?: ReportMeta[]) => Promise<boolean>>(
    async () => false
  );
  const restoredReportKeyRef = useRef("");
  const restoreInFlightRef = useRef("");
  const accessLockedRef = useRef(false);
  const authTokenRef = useRef("");
  const dashboardLoadRef = useRef<{ uid: string; promise: Promise<void> | null }>({
    uid: "",
    promise: null,
  });
  const dashboardLoadedUidRef = useRef("");

  const getSessionWithTimeout = async (timeoutMs = 8000) => {
    let timeoutId: number | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = window.setTimeout(() => {
        reject(
          new Error(
            "Authentication session check timed out. Please refresh and try again."
          )
        );
      }, timeoutMs);
    });

    try {
      return await Promise.race([
        supabase.auth.getSession(),
        timeoutPromise,
      ]);
    } finally {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    }
  };

  const getAuthHeaders = async (extra: Record<string, string> = {}) => {
    // Prefer the session token already obtained during dashboard initialization
    // so a slow/hung Supabase getSession() call cannot leave the dashboard in
    // "Loading your account access…" forever. Supabase auth state events keep
    // this token current after refresh/sign-in.
    if (authTokenRef.current) {
      return {
        Accept: "application/json",
        Authorization: `Bearer ${authTokenRef.current}`,
        ...extra,
      };
    }

    // If there is no cached token, use the same bounded session lookup used
    // during dashboard initialization.
    const {
      data: { session },
      error,
    } = await getSessionWithTimeout();

    if (error || !session?.access_token) {
      throw new Error("Authentication session expired. Please log in again.");
    }

    authTokenRef.current = session.access_token;

    return {
      Accept: "application/json",
      Authorization: `Bearer ${session.access_token}`,
      ...extra,
    };
  };

  const _fetchReports = async (uid: string, limit = 20, signal?: AbortSignal) => {
    const headers = await getAuthHeaders();

    const res = await fetch(
      `${API_BASE}/analyze/reports?limit=${limit}`,
      {
        signal,
        cache: "no-store",
        headers,
      }
    );

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      const detail =
        typeof errorData?.detail === "string"
          ? errorData.detail
          : errorData?.detail?.message || `Failed to load reports (${res.status})`;

      const error = new Error(detail) as Error & { status?: number };
      error.status = res.status;
      throw error;
    }

    const data = await res.json();

    if (!data || !Array.isArray(data.reports)) {
      throw new Error("Invalid reports response");
    }

    return data as { reports: ReportMeta[] };
  };

  const _fetchReport = async (reportId: string, signal?: AbortSignal) => {
    const headers = await getAuthHeaders();

    const res = await fetch(`${API_BASE}/analyze/report/${reportId}`, {
      signal,
      cache: "no-store",
      headers,
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      const detail =
        typeof errorData?.detail === "string"
          ? errorData.detail
          : errorData?.detail?.message || `Failed to load report (${res.status})`;

      const error = new Error(detail) as Error & { status?: number };
      error.status = res.status;
      throw error;
    }

    const report = await res.json();
    return {
      ...report,
      id: reportId,
    };
  };

  const _pollSyncStatus = async (jobIdValue: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(
      `${API_BASE}/shopify/sync-status?job_id=${encodeURIComponent(jobIdValue)}`,
      { headers }
    );
    if (!res.ok) throw new Error("Poll failed");
    return res.json();
  };

  const loadReports = async (uid: string) => {
    if (!uid || accessLockedRef.current) return;

    const requestId = ++reportsRequestIdRef.current;

    // Cancel the previous report-list request so an older response cannot
    // overwrite a newer successful one.
    reportsAbortRef.current?.abort();

    setReportsLoading(true);
    setReportsError("");

    let lastError: unknown = null;

    // One bounded retry handles short transient network/API failures.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (requestId !== reportsRequestIdRef.current) return;

      if (attempt > 0) {
        await new Promise(resolve => setTimeout(resolve, 600));
        if (requestId !== reportsRequestIdRef.current) return;
      }

      // Each retry gets a fresh controller. A timed-out controller cannot
      // be reused because AbortController stays aborted forever.
      const controller = new AbortController();
      reportsAbortRef.current = controller;
      const timeoutId = window.setTimeout(
        () => controller.abort(),
        15000
      );

      try {
        const data = await _fetchReports(uid, 20, controller.signal);

        if (
          requestId !== reportsRequestIdRef.current ||
          accessLockedRef.current
        ) {
          return;
        }

        setReports(data.reports);
        setReportsError("");
        setReportsLoading(false);
        return;
      } catch (err: unknown) {
        lastError = err;

        if (
          getUnknownErrorStatus(err) === 401 &&
          requestId === reportsRequestIdRef.current
        ) {
          accessLockedRef.current = true;
          setReports([]);
          setReportsLoading(false);
          setReportsError(
            "Your login session has expired. Please log in again."
          );
          setSelectedReport(null);
          setComparisonReport(null);
          setReportOpenError("");
          setNewAnalysisMode(false);
          setFile(null);
          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }
          return;
        }

        if (
          getUnknownErrorStatus(err) === 403 &&
          requestId === reportsRequestIdRef.current &&
          /trial.*ended|trial_expired|product_locked|choose a paid plan/i.test(
            err instanceof Error ? err.message : ""
          )
        ) {
          // The server is the final authority. If report history itself
          // says the trial has ended, immediately switch to the same
          // full locked wall used by the usage check.
          accessLockedRef.current = true;
          reportsRequestIdRef.current += 1;
          openReportRequestIdRef.current += 1;
          reportsAbortRef.current?.abort();
          openReportAbortRef.current?.abort();

          setTrialExpired(true);
          setUserPlan("free");
          setSelectedReport(null);
          setComparisonReport(null);
          setReports([]);
          setReportsLoading(false);
          setReportsError("");
          setReportOpenError("");
          setNewAnalysisMode(false);
          setFile(null);
          setAnalyzing(false);
          setSyncing(false);
          setSyncMessage("");
          setShowUpgrade(true);

          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }
          return;
        }

        if (requestId !== reportsRequestIdRef.current) return;

        console.warn(
          `Reports load attempt ${attempt + 1} failed:`,
          err
        );
      } finally {
        window.clearTimeout(timeoutId);

        if (reportsAbortRef.current === controller) {
          reportsAbortRef.current = null;
        }
      }
    }

    if (requestId !== reportsRequestIdRef.current) return;

    // IMPORTANT: preserve the existing reports on a background refresh
    // failure. Never turn a transient failure into "No reports yet".
    setReportsError(
      lastError instanceof Error
        ? lastError.message
        : "Unable to load reports"
    );
    setReportsLoading(false);
  };

  const _fetchUsage = async (uid: string, signal?: AbortSignal): Promise<UsageResponse> => {
    const headers = await getAuthHeaders();

    const res = await fetch(`${API_BASE}/analyze/usage/${uid}`, {
      signal,
      cache: "no-store",
      headers,
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      const detail =
        typeof errorData?.detail === "string"
          ? errorData.detail
          : errorData?.detail?.message || `Failed to load usage (${res.status})`;

      const error = new Error(detail) as Error & { status?: number };
      error.status = res.status;
      throw error;
    }

    return res.json();
  };

  const applyUsage = (u: UsageResponse) => {
    // Product access and analysis quota are separate concepts.
    // `can_analyze` must NEVER be used as the global product lock because
    // a paid Starter/Pro user can exhaust analysis quota while retaining
    // access to existing reports and other entitled product features.
    //
    // IMPORTANT: fail closed on unknown/stale plan values.
    // An expired account must never remain accessible merely because the
    // backend happens to return plan="trial" without an active trial flag.
    const serverLocked =
      u?.product_locked === true ||
      u?.trial_expired === true;

    const rawPlan = String(u?.plan || "").trim().toLowerCase();
    const paidPlan =
      rawPlan === "starter" ||
      rawPlan === "pro";

    // An active trial is valid only when the backend explicitly says it is
    // active AND provides a valid future end timestamp plus server time.
    // This prevents stale/malformed trial responses from becoming Pro access.
    const trialEndsAtMs =
      typeof u?.trial_ends_at === "string"
        ? new Date(u.trial_ends_at).getTime()
        : NaN;
    const serverNowMs =
      typeof u?.server_now === "string"
        ? new Date(u.server_now).getTime()
        : NaN;
    const trialDaysLeftValue = Number(u?.trial_days_left ?? 0);

    const activeTrial =
      u?.trial === true &&
      u?.trial_expired !== true &&
      u?.product_locked !== true &&
      trialDaysLeftValue > 0 &&
      Number.isFinite(trialEndsAtMs) &&
      Number.isFinite(serverNowMs) &&
      trialEndsAtMs > serverNowMs;

    // Only these states are allowed to access the product:
    //   - paid Starter
    //   - paid Pro
    //   - an explicitly active trial
    //
    // Anything else is treated as locked. This prevents stale "trial"
    // plan values from exposing report history after refresh.
    const productLocked =
      serverLocked ||
      (!paidPlan && !activeTrial);

    const effectivePlan = productLocked
      ? "free"
      : paidPlan
        ? rawPlan
        : "pro"; // active trial gets Pro-level trial features

    setUsageLoaded(true);
    setUsageError("");
    setUserPlan(effectivePlan);
    setTrialExpired(productLocked);

    if (activeTrial) {
      const nextTrialEndsAt =
        typeof u?.trial_ends_at === "string"
          ? u.trial_ends_at
          : null;

      const backendNowMs =
        typeof u?.server_now === "string"
          ? new Date(u.server_now).getTime()
          : NaN;

      const clientNowMs = Date.now();

      setTrialDaysLeft(trialDaysLeftValue);
      setTrialEndsAt(nextTrialEndsAt);

      if (Number.isFinite(backendNowMs)) {
        setServerClockOffsetMs(backendNowMs - clientNowMs);
      } else {
        // `activeTrial` already requires a valid server timestamp, so this is
        // defensive only; fail closed rather than trusting the local clock.
        setServerClockOffsetMs(0);
        setTrialCountdown(null);
      }

      trialExpiryRefreshRef.current = false;
    } else {
      setTrialDaysLeft(null);
      setTrialEndsAt(null);
      setServerClockOffsetMs(0);
      setTrialCountdown(null);
      trialExpiryRefreshRef.current = false;
    }

    if (productLocked) {
      // Product expiry is authoritative. Invalidate every in-flight
      // request and clear every piece of protected product state.
      accessLockedRef.current = true;
      reportsRequestIdRef.current += 1;
      openReportRequestIdRef.current += 1;
      reportsAbortRef.current?.abort();
      openReportAbortRef.current?.abort();

      setSelectedReport(null);
      setComparisonReport(null);
      setReports([]);
      setReportsLoading(false);
      setReportsError("");
      setReportOpenError("");
      setNewAnalysisMode(false);
      setFile(null);
      setAnalyzing(false);
      setSyncing(false);
      setSyncMessage("");
      setShowUpgrade(true);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } else {
      accessLockedRef.current = false;

      if (effectivePlan === "starter" || effectivePlan === "pro" || u?.trial) {
        setShowUpgrade(false);
      }
    }

    return effectivePlan;
  };

  const loadUsage = async (uid: string) => {
    const activationRequired =
      upgraded &&
      (upgradedPlan === "starter" || upgradedPlan === "pro");

    if (activationRequired) {
      setBillingActivating(true);
      setBillingActivationMessage("Confirming your payment and activating your plan…");
      setUsageError("");
      setShowUpgrade(false);
    }

    const maxAttempts = activationRequired ? 6 : 1;
    const retryDelays = [0, 1000, 2000, 3000, 4000, 5000];

    try {
      let lastUsage: UsageResponse | null = null;

      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (attempt > 0) {
          await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]));
        }

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 10000);

        try {
          const u = await _fetchUsage(uid, controller.signal);
          lastUsage = u;
          const plan = applyUsage(u);

          if (!activationRequired) {
            if (plan === "starter" || plan === "pro") {
              setShowUpgrade(false);
            } else if (u?.trial_expired && !u?.trial) {
              setShowUpgrade(true);
            }
            return;
          }

          const activated =
            plan === upgradedPlan ||
            (upgradedPlan === "pro" && plan === "pro");

          if (activated) {
            setBillingActivating(false);
            setBillingActivationMessage("");
            setShowUpgrade(false);

            // Remove checkout flags so a normal refresh does not repeat
            // the activation polling cycle.
            router.replace("/dashboard", { scroll: false });
            return;
          }
        } catch (err: unknown) {
          console.warn(`Usage load attempt ${attempt + 1} failed:`, err);

          const authFailed =
            /Authentication session expired/i.test(
              err instanceof Error ? err.message : ""
            ) ||
            getUnknownErrorStatus(err) === 401;

          if (authFailed) {
            accessLockedRef.current = true;
            reportsRequestIdRef.current += 1;
            openReportRequestIdRef.current += 1;
            reportsAbortRef.current?.abort();
            openReportAbortRef.current?.abort();
            setSelectedReport(null);
            setComparisonReport(null);
            setReports([]);
            setReportsLoading(false);
            setReportsError("");
            setReportOpenError("");
            setNewAnalysisMode(false);
            setFile(null);
            setTrialExpired(false);
            setTrialCountdown(null);
            setTrialEndsAt(null);
            setTrialDaysLeft(null);
            setServerClockOffsetMs(0);
            trialExpiryRefreshRef.current = false;
            setUsageError(
              "Your login session has expired. Please log in again."
            );
            setUsageLoaded(false);
            setBillingActivating(false);
            return;
          }

          if (!activationRequired) {
            const message =
              err instanceof Error
                ? err.name === "AbortError"
                  ? "Account access request timed out"
                  : err.message
                : "Unable to load account access";

            setUsageError(message);
            setUsageLoaded(false);
            setUserPlan("free");
            setTrialExpired(false);
            setTrialCountdown(null);
            setTrialEndsAt(null);
            setTrialDaysLeft(null);
            setServerClockOffsetMs(0);
            trialExpiryRefreshRef.current = false;

            accessLockedRef.current = true;
            reportsRequestIdRef.current += 1;
            openReportRequestIdRef.current += 1;
            reportsAbortRef.current?.abort();
            openReportAbortRef.current?.abort();

            setSelectedReport(null);
            setComparisonReport(null);
            setReports([]);
            setReportsLoading(false);
            setReportOpenError("");
            setNewAnalysisMode(false);
            setFile(null);
            setShowUpgrade(false);

            if (fileInputRef.current) {
              fileInputRef.current.value = "";
            }
          }
        } finally {
          window.clearTimeout(timeoutId);
        }
      }

      if (activationRequired) {
        setBillingActivating(false);
        setBillingActivationMessage(
          "Payment received — we're still confirming your subscription. Please refresh in a moment."
        );
        setShowUpgrade(false);
      } else if (lastUsage?.trial_expired && !lastUsage?.trial) {
        setShowUpgrade(true);
      }
    } finally {
      if (activationRequired) {
        setBillingActivating(false);
      }
    }
  };

  const loadDashboard = async (uid: string) => {
    if (!uid) return;

    // ACCESS FIRST: never load reports/stores until the account's current
    // billing state has been verified. This prevents an expired user from
    // briefly seeing or opening old reports during the usage-request race.
    accessLockedRef.current = true;
    setUsageLoaded(false);
    setUsageError("");
    setReports([]);
    setReportsLoading(true);
    setSelectedReport(null);
    setComparisonReport(null);
    setSavedQA([]);
    setReportOpenError("");

    // Billing initialization remains best-effort. Reuse the authenticated
    // token already captured from the dashboard auth flow rather than calling
    // Supabase getSession() again during auth initialization.
    const authToken = authTokenRef.current;
    if (authToken) {
      void fetch(`${API_BASE}/billing/init-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
      }).catch((err) => {
        console.warn("Billing initialization skipped:", err);
      });
    }

    // STEP 1 — usage/access is authoritative.
    await loadUsage(uid);

    // IMPORTANT: accessLockedRef is set by applyUsage/loadUsage. If the
    // account is expired, unknown, or otherwise unverifiable, stop here.
    if (accessLockedRef.current) {
      return;
    }

    // STEP 2 — only now load report history.
    await loadReports(uid);

    // A report request can still fail/lock independently. Never continue
    // loading store data after the account becomes locked.
    if (accessLockedRef.current) {
      return;
    }

    // STEP 3 — stores are background data for active accounts only.
    const storeController = new AbortController();
    const storeTimeoutId = window.setTimeout(
      () => storeController.abort(),
      12000
    );

    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `${API_BASE}/shopify/stores`,
        {
          signal: storeController.signal,
          cache: "no-store",
          headers,
        }
      );

      if (!res.ok) {
        throw new Error(`Failed to load stores (${res.status})`);
      }

      const storeData = await res.json();

      if (!accessLockedRef.current && Array.isArray(storeData?.stores)) {
        setStores(storeData.stores);
      }
    } catch (err) {
      console.warn("Failed loading stores:", err);
    } finally {
      window.clearTimeout(storeTimeoutId);
    }
  };

  const openReport = async (
    reportId: string,
    reportListOverride?: ReportMeta[]
  ): Promise<boolean> => {
    if (!reportId || accessLockedRef.current || trialExpired) {
      if (trialExpired) setShowUpgrade(true);
      return false;
    }

    setNewAnalysisMode(false);

    // Saved Copilot answers belong to one report only. Prevent them from
    // being attached to a different report during a report switch.
    const isSameReport =
      selectedReport?.id === reportId ||
      selectedReport?.session_id === reportId;
    if (!isSameReport) setSavedQA([]);

    const requestId = ++openReportRequestIdRef.current;

    openReportAbortRef.current?.abort();
    const controller = new AbortController();
    openReportAbortRef.current = controller;
    const openTimeoutId = window.setTimeout(() => controller.abort(), 15000);

    setReportOpenError("");

    try {
      // Use the list that was actually fetched when auto-opening the first
      // report. This avoids stale React state during the same refresh.
      const listForComparison = reportListOverride || reports;
      const currentIndex = listForComparison.findIndex(
        r => r.id === reportId
      );

      const current = await _fetchReport(reportId, controller.signal);

      if (
        requestId !== openReportRequestIdRef.current ||
        accessLockedRef.current ||
        trialExpired
      ) {
        return false;
      }

      setSelectedReport(current);

      // The usage endpoint is the authoritative source for the active plan.
      // Do not overwrite it with potentially stale plan metadata on a report.
      // If the report is not in the current sidebar list, there is no
      // reliable previous report to compare against. Do not accidentally
      // compare it with the first (usually newest) report.
      const prev =
        currentIndex >= 0 ? listForComparison[currentIndex + 1] : undefined;

      if (prev?.id) {
        const previous = await _fetchReport(prev.id, controller.signal);

        if (
          requestId !== openReportRequestIdRef.current ||
          accessLockedRef.current ||
          trialExpired
        ) {
          return false;
        }

        setComparisonReport(previous);
      } else {
        setComparisonReport(null);
      }

      if (userId) {
        window.localStorage.setItem(
          `dataagentx:last-report:${userId}`,
          reportId
        );
      }
      return true;
    } catch (err: unknown) {
      if (getUnknownErrorName(err) === "AbortError" && requestId === openReportRequestIdRef.current) {
        setReportOpenError("Opening this report timed out. Please try again.");
      } else if (requestId === openReportRequestIdRef.current) {
        const message =
          err instanceof Error ? err.message : "Unable to open this report";
        const status = getUnknownErrorStatus(err);

        if (status === 401 || /Authentication session expired/i.test(message)) {
          accessLockedRef.current = true;
          setSelectedReport(null);
          setComparisonReport(null);
          setReports([]);
          setReportOpenError("Your login session has expired. Please log in again.");
          setNewAnalysisMode(false);
          setFile(null);
          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }
          return false;
        }

        if (
          /free trial has ended/i.test(message) ||
          /choose a paid plan/i.test(message) ||
          /trial.*ended/i.test(message)
        ) {
          accessLockedRef.current = true;
          setTrialExpired(true);
          setUserPlan("free");
          setSelectedReport(null);
          setComparisonReport(null);
          setReports([]);
          setNewAnalysisMode(false);
          setFile(null);
          setShowUpgrade(true);

          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }
          return false;
        }

        console.error("Failed to open report:", err);
        setReportOpenError(`Unable to restore this report. ${message} Try selecting it again.`);
      }
      return false;
    } finally {
      window.clearTimeout(openTimeoutId);
    }
  };

  const getValidShop = () => {
    const shop = shopDomain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
    return shop && shop.endsWith(".myshopify.com") ? shop : null;
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    if (
      !usageLoaded ||
      trialExpired ||
      accessLockedRef.current ||
      userPlan === "free"
    ) {
      setShowUpgrade(true);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    const f = e.target.files?.[0];

    if (f?.name.toLowerCase().endsWith(".csv")) {
      setNewAnalysisMode(true);
      setFile(f);
    } else {
      alert("Please select a CSV file");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleTrySampleData = async () => {
    if (
      !usageLoaded ||
      trialExpired ||
      accessLockedRef.current ||
      userPlan === "free"
    ) {
      setShowUpgrade(true);
      return;
    }
    const sampleFile = new File([SAMPLE_STORE_CSV], "sample-store-data.csv", {
      type: "text/csv",
    });
    setNewAnalysisMode(true);
    setFile(sampleFile);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    await analyzeFile(sampleFile);
  };

  const analyzeFile = async (overrideFile?: File) => {
    const targetFile = overrideFile || file;
    if (!targetFile || !userId) return;

    // Frontend guard for UX. Backend is still the authoritative access control.
    if (
      !usageLoaded ||
      trialExpired ||
      accessLockedRef.current ||
      userPlan === "free"
    ) {
      setShowUpgrade(true);
      setFile(null);
      setNewAnalysisMode(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setAnalyzing(true);

    try {
      const fd = new FormData();
      fd.append("file", targetFile);
      setFile(targetFile);

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 120000);

      let res: Response;

      try {
        const headers = await getAuthHeaders();
        res = await fetch(`${API_BASE}/analyze/`, {
          method: "POST",
          body: fd,
          signal: controller.signal,
          headers,
        });
        window.clearTimeout(timeout);
      } catch (err: unknown) {
        window.clearTimeout(timeout);

        if (getUnknownErrorName(err) === "AbortError") {
          await loadDashboard(userId);
          setFile(null);
          setNewAnalysisMode(false);

          if (trialExpired || accessLockedRef.current) {
            setSelectedReport(null);
            setComparisonReport(null);
          }

          return;
        }

        throw err;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const detail =
          typeof errData?.detail === "string"
            ? errData.detail
            : errData?.detail?.message || "Upload failed";

        if (res.status === 401) {
          accessLockedRef.current = true;
          setSelectedReport(null);
          setComparisonReport(null);
          setReports([]);
          setReportOpenError("Your login session has expired. Please log in again.");
          setNewAnalysisMode(false);
          setFile(null);
          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }
          return;
        }

        if (
          res.status === 403 &&
          (
            /free trial has ended/i.test(detail) ||
            /choose a paid plan/i.test(detail) ||
            /trial.*ended/i.test(detail)
          )
        ) {
          accessLockedRef.current = true;
          setTrialExpired(true);
          setUserPlan("free");
          setSelectedReport(null);
          setComparisonReport(null);
          setReports([]);
          setReportOpenError("");
          setNewAnalysisMode(false);
          setFile(null);
          setShowUpgrade(true);

          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }

          return;
        }

        if (res.status === 403 && /limit_reached/i.test(detail)) {
          setShowUpgrade(true);
          setFile(null);
          setNewAnalysisMode(false);

          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }

          return;
        }

        throw new Error(detail);
      }

      setFile(null);
      setNewAnalysisMode(false);
      await loadDashboard(userId);
    } catch (err: unknown) {
      console.error(err);
      alert(
        `Analysis failed: ${getUnknownErrorMessage(err) || "Unknown error"}\n\nMake sure your CSV has customer_id, order_date, revenue columns.`
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const connectShopify = () => {
    if (!shopifyProAccess || trialExpired || accessLockedRef.current) {
      setShowUpgrade(true);
      return;
    }

    const shop = getValidShop();
    if (!shop) { alert("Enter a valid .myshopify.com domain"); return; }
    window.location.assign(
      `/api/shopify/connect?shop=${encodeURIComponent(shop)}&user_id=${encodeURIComponent(userId)}`
    );
};

  const handleSync = async () => {
    if (
      !shopifyProAccess ||
      trialExpired ||
      accessLockedRef.current
    ) {
      setShowUpgrade(true);
      return;
    }

    const shop = getValidShop() || stores[0]?.shop || null;
    if (!shop) { alert("Enter a valid .myshopify.com domain"); return; }
    setSyncing(true); setSyncMessage("Starting sync...");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `${API_BASE}/shopify/sync?shop=${encodeURIComponent(shop)}`,
        { method: "POST", headers }
      );
      if (!res.ok) throw new Error("Sync failed");
      const data = await res.json();
      const syncJobId = data.job_id || data.jobId;
      if (!syncJobId) throw new Error("Missing job id");
      setSyncMessage("Analyzing your store...");
      let done = false;
      while (!done) {
        const status = await _pollSyncStatus(syncJobId);
        if (status.status === "completed") { await loadDashboard(userId); done = true; }
        else if (status.status === "failed") throw new Error(status.error_message || "Sync failed");
        else await new Promise(r => setTimeout(r, 3000));
      }
      setSyncMessage("Sync complete ✓");
    } catch (err: unknown) {
      console.error(err);
      setSyncMessage(
        getUnknownErrorStatus(err) === 401 || /Authentication session expired/i.test(getUnknownErrorMessage(err))
          ? "Your login session has expired. Please log in again."
          : "Sync failed"
      );
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncMessage(""), 2500);
    }
  };

  const handleLogout = async () => {
    // Always clear the browser's Supabase session before leaving.
    // If the network is temporarily slow, do not trap the user on the dashboard.
    try {
      await Promise.race([
        supabase.auth.signOut({ scope: "local" }),
        new Promise((resolve) => window.setTimeout(resolve, 3000)),
      ]);
    } catch (err) {
      console.warn("Logout request failed; redirecting to login anyway:", err);
    } finally {
      window.location.replace("/login");
    }
  };


  // Expiry is authoritative in the UI. Lock access and cancel requests
  // immediately; defer visual state resets to avoid effect-time cascading renders.
  useEffect(() => {
    openReportRef.current = openReport;
  });

  useEffect(() => {
    if (!trialExpired) return;

    accessLockedRef.current = true;
    reportsRequestIdRef.current += 1;
    openReportRequestIdRef.current += 1;

    reportsAbortRef.current?.abort();
    openReportAbortRef.current?.abort();

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    const resetTimer = window.setTimeout(() => {
      setSelectedReport(null);
      setComparisonReport(null);
      setReports([]);
      setReportsLoading(false);
      setReportsError("");
      setReportOpenError("");
      setNewAnalysisMode(false);
      setFile(null);
      setAnalyzing(false);
      setSyncing(false);
      setSyncMessage("");
      setShowUpgrade(true);
    }, 0);

    return () => window.clearTimeout(resetTimer);
  }, [trialExpired]);

  useEffect(() => {
    loadUsageRef.current = loadUsage;
  });

  // Live trial countdown. The backend remains authoritative for access;
  // this timer is display-only and re-checks the backend at the exact end.
  useEffect(() => {
    if (!trialEndsAt || trialExpired || userPlan !== "pro") {
      const resetTimer = window.setTimeout(() => setTrialCountdown(null), 0);
      return () => window.clearTimeout(resetTimer);
    }

    const trialEndsAtMs = new Date(trialEndsAt).getTime();

    if (!Number.isFinite(trialEndsAtMs)) {
      const resetTimer = window.setTimeout(() => setTrialCountdown(null), 0);
      return () => window.clearTimeout(resetTimer);
    }

    const formatRemaining = (remainingMs: number) => {
      const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      return `${days}d ${hours}h ${minutes}m ${seconds}s`;
    };

    const tick = () => {
      const adjustedNowMs = Date.now() + serverClockOffsetMs;
      const remainingMs = trialEndsAtMs - adjustedNowMs;

      if (remainingMs <= 0) {
        // Never display a zeroed "Full Pro" banner. The backend remains the
        // authority, so clear the active countdown while access is rechecked.
        setTrialCountdown(null);

        if (!trialExpiryRefreshRef.current && userId) {
          trialExpiryRefreshRef.current = true;
          void loadUsageRef.current(userId);
        }

        return;
      }

      setTrialCountdown(formatRemaining(remainingMs));
    };

    const initialTickTimer = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);

    return () => {
      window.clearTimeout(initialTickTimer);
      window.clearInterval(interval);
    };
  }, [
    trialEndsAt,
    trialExpired,
    userPlan,
    serverClockOffsetMs,
    userId,
  ]);

  useEffect(() => {
    if (
      !userId ||
      !usageLoaded ||
      !hasProductAccess ||
      reportsLoading ||
      accessLockedRef.current
    ) {
      return;
    }

    const storageKey = `dataagentx:last-report:${userId}`;
    if (restoredReportKeyRef.current === storageKey || restoreInFlightRef.current === storageKey) return;

    let savedReportId = "";
    try {
      savedReportId = window.localStorage.getItem(storageKey)?.trim() || "";
    } catch (error) {
      console.warn("Unable to read last opened report:", error);
      return;
    }

    if (!savedReportId) return;

    const accessibleReport = reports.some((report) => report.id === savedReportId);
    if (!accessibleReport) {
      try {
        window.localStorage.removeItem(storageKey);
      } catch (error) {
        console.warn("Unable to clear inaccessible last report:", error);
      }
      return;
    }

    if (
      selectedReport?.id === savedReportId ||
      selectedReport?.session_id === savedReportId
    ) {
      restoredReportKeyRef.current = storageKey;
      return;
    }

    restoreInFlightRef.current = storageKey;
    const restoreTimer = window.setTimeout(() => {
      void openReportRef.current(savedReportId, reports).then((opened) => {
        if (opened) {
          restoredReportKeyRef.current = storageKey;
        }
        if (restoreInFlightRef.current === storageKey) {
          restoreInFlightRef.current = "";
        }
      });
    }, 0);
    return () => {
      window.clearTimeout(restoreTimer);
      if (restoreInFlightRef.current === storageKey) {
        restoreInFlightRef.current = "";
      }
    };
  }, [hasProductAccess, reports, reportsLoading, usageLoaded, userId, selectedReport]);

  useEffect(() => {
    const ping = () => fetch(`${API_BASE}/health`).catch(() => {});
    ping();
    const interval = setInterval(ping, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [API_BASE]);

  useEffect(() => {
    loadDashboardRef.current = loadDashboard;
  });

  useEffect(() => {
    let mounted = true;
    let redirectTimer: number | null = null;

    const clearRedirectTimer = () => {
      if (redirectTimer !== null) {
        window.clearTimeout(redirectTimer);
        redirectTimer = null;
      }
    };

    const loadDashboardOnce = (uid: string) => {
      if (!uid || !mounted) return Promise.resolve();

      if (dashboardLoadedUidRef.current === uid) {
        return Promise.resolve();
      }

      if (dashboardLoadRef.current.uid && dashboardLoadRef.current.uid !== uid) {
        dashboardLoadedUidRef.current = "";
      }

      if (
        dashboardLoadRef.current.uid === uid &&
        dashboardLoadRef.current.promise
      ) {
        return dashboardLoadRef.current.promise;
      }

      const promise = loadDashboardRef.current(uid).finally(() => {
        if (dashboardLoadRef.current.promise === promise) {
          dashboardLoadRef.current = { uid: "", promise: null };
        }
        dashboardLoadedUidRef.current = uid;
      });

      dashboardLoadRef.current = { uid, promise };
      return promise;
    };

    const applyAuthenticatedSession = (session: Session | null) => {
      if (!mounted || !session?.user?.id || !session?.access_token) return;

      clearRedirectTimer();
      authTokenRef.current = session.access_token;
      setUser(session.user);
      setCheckingSession(false);

      // Do not await loadDashboard from inside onAuthStateChange.
      // Supabase can be holding its internal auth lock while dispatching
      // the event; using the already-cached access token avoids that race.
      void loadDashboardOnce(session.user.id).catch((err) => {
        if (mounted) {
          console.error("Dashboard data load failed:", err);
        }
      });
    };

    const scheduleUnauthenticatedRedirect = () => {
      clearRedirectTimer();

      // A transient null session can occur while the browser auth state is
      // being restored. Give Supabase a moment and verify once more before
      // sending the user to /login.
      redirectTimer = window.setTimeout(async () => {
        if (!mounted) return;

        try {
          const { data } = await getSessionWithTimeout(5000);
          if (data?.session) {
            applyAuthenticatedSession(data.session);
            return;
          }
        } catch (err) {
          console.warn("Final dashboard session check failed:", err);
        }

        if (mounted) {
          authTokenRef.current = "";
          setCheckingSession(false);
          router.replace("/login");
        }
      }, 2000);
    };

    const init = async () => {
      try {
        const { data, error } = await getSessionWithTimeout();

        if (!mounted) return;

        if (error) {
          console.warn("Dashboard session check returned an error:", error);
          scheduleUnauthenticatedRedirect();
          return;
        }

        if (data?.session) {
          applyAuthenticatedSession(data.session);
        } else {
          scheduleUnauthenticatedRedirect();
        }
      } catch (err) {
        console.error("Dashboard auth init failed:", err);

        if (mounted) {
          scheduleUnauthenticatedRedirect();
        }
      }
    };

    window.scrollTo({ top: 0, behavior: "instant" });
    void init();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (session?.access_token) {
        authTokenRef.current = session.access_token;
      }

      if (
        session &&
        (event === "INITIAL_SESSION" || event === "SIGNED_IN")
      ) {
        applyAuthenticatedSession(session);
        return;
      }

      if (session && event === "USER_UPDATED") {
        setUser(session.user);
          return;
      }

      // TOKEN_REFRESHED only updates authTokenRef above. It must not reload
      // the entire dashboard every time Supabase refreshes the JWT.
      // Only a real SIGNED_OUT event should immediately clear the session.
      // Do not treat INITIAL_SESSION/other transient null-session events as
      // a logout, otherwise the dashboard can randomly bounce to /login.
      if (event === "SIGNED_OUT") {
        clearRedirectTimer();
        authTokenRef.current = "";
        dashboardLoadedUidRef.current = "";
        dashboardLoadRef.current = { uid: "", promise: null };
        setCheckingSession(false);
        router.replace("/login");
      }
    });

    return () => {
      mounted = false;
      clearRedirectTimer();
      sub.subscription.unsubscribe();
    };
  }, [router]);

  if (checkingSession) {
    return (
      <main className="min-h-screen bg-[#070B14] flex items-center justify-center">
        <div className="w-12 h-12 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 animate-pulse" />
      </main>
    );
  }

  const userName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "User";
  
  return (
    <div className="min-h-screen bg-[#070B14] text-white flex font-sans">
      {showUpgrade && (
        <UpgradeModal
          onClose={() => setShowUpgrade(false)}
          userId={userId}
        />
      )}

  
      {/* Ambient glows */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-indigo-600/8 rounded-full blur-[120px]" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-violet-600/6 rounded-full blur-[120px]" />
      </div>
  
      {/* SIDEBAR */}
      <ReportsSidebar
        reports={hasProductAccess ? reports : []}
        reportsLoading={
          !usageLoaded ||
          (hasProductAccess && reportsLoading)
        }
        reportsError={
          hasProductAccess
            ? reportsError
            : ""
        }
        onRetryReports={() => {
          if (userId) void loadReports(userId);
        }}
        selectedReport={selectedReport}
        openReport={openReport}
        hasConnectedStore={hasConnectedStore}
        handleLogout={handleLogout}
        reportsLocked={usageLoaded && !hasProductAccess}
        onUpgradeClick={() => setShowUpgrade(true)}
      />
      
      {/* ── MAIN ── */}
      <main className="relative z-10 flex-1 overflow-y-auto h-screen">

       
       {/* ── TOPBAR ── */}
        <header className="sticky top-0 z-30 bg-[#070B14]/80 backdrop-blur-xl border-b border-white/[0.05] px-4 lg:px-8 py-3.5 flex items-center justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white truncate">
              {selectedReport ? "Store Intelligence" : `Welcome back, ${userName}`}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {selectedReport ? "AI-powered business insights" : "Connect a store or upload data to begin"}
            </p>
          </div>
        
          <div className="flex flex-wrap items-center gap-2">

            {/* Trial Banner */}
            {trialCountdown !== null && !trialExpired && (
              <div className="px-4 py-2 rounded-xl bg-indigo-500/90 backdrop-blur
                border border-indigo-400/30 flex items-center gap-2 shadow-lg">
                <Zap size={13} className="text-white flex-shrink-0" />
                <span className="text-xs font-semibold text-white whitespace-nowrap tabular-nums">
                  🎉 {trialCountdown} · Full Pro
                </span>
                <button
                  onClick={() => setShowUpgrade(true)}
                  className="text-[10px] font-black text-white bg-white/20
                    hover:bg-white/30 px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap">
                  Upgrade →
                </button>
              </div>
            )}        
            {/* Shopify connect bar — Pro only */}
            {shopifyProAccess && (
<div className="flex items-center gap-1.5 bg-white/[0.03] border border-white/[0.06] rounded-xl px-3 py-1.5">
              <Store size={13} className="text-slate-500 flex-shrink-0" />
              <input


                type="text"
                value={shopDomain}
                onChange={e => setShopDomain(e.target.value)}
                onKeyDown={e => e.key === "Enter" && connectShopify()}
                placeholder="store.myshopify.com"
                className="bg-transparent outline-none text-xs text-white placeholder:text-slate-600 w-44"
              />
              <button
                onClick={connectShopify}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-black transition-colors whitespace-nowrap"
              >
                Connect
              </button>
            
              <button
                onClick={handleSync}
                disabled={syncing}
                title="Shopify sync requires Pro plan"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-black flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw size={11} className={syncing ? "animate-spin" : ""} />
                {syncing ? "Syncing" : "Sync"}
              </button>       
            </div>
            )}
        
            {/* New Analysis */}
            {hasProductAccess && selectedReport && (
              <button
                onClick={() => {
                  openReportAbortRef.current?.abort();
                  setNewAnalysisMode(true);
                  setSelectedReport(null);
                  setComparisonReport(null);
                  setSavedQA([]);
                  setReportOpenError("");
                  setFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06] hover:border-indigo-500/20 rounded-xl text-[11px] font-bold text-slate-400 hover:text-white transition-all"
              >
                <RefreshCw size={11} />
                New Analysis
              </button>
            )}
        
            {/* PDF Download */}
            {hasProductAccess && selectedReport && (
                 <DownloadReport
                reportId={selectedReport.id || ""}
                plan={userPlan}
                savedQA={savedQA}
                onUpgradeClick={() => setShowUpgrade(true)}
              />
            )}     
            {/* CSV upload */}
            {hasProductAccess && (
            <div className="flex items-center gap-1.5 bg-white/[0.03] border border-white/[0.06] rounded-xl px-3 py-1.5">
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 cursor-pointer hover:text-white transition-colors">
                <UploadCloud size={13} />
                {file ? file.name.slice(0, 16) + "…" : "Choose CSV"}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => {
                    setNewAnalysisMode(true);
                    handleFileSelect(e);
                  }}
                />
              </label>
              {file && (
                <button
                  onClick={() => { void analyzeFile(); }}
                  disabled={analyzing}
                  className="px-3 py-1.5 rounded-lg bg-white text-black text-[11px] font-black flex items-center gap-1.5 hover:bg-slate-200 disabled:opacity-50 transition-colors"
                >
                  {analyzing ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
                  {analyzing ? "Analyzing" : "Run"}
                </button>
              )}
            </div>
            )}
        
            {/* Logout */}
            <button
              onClick={handleLogout}
              aria-label="Log out"
              title="Log out"
              className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-slate-500 hover:text-red-400 hover:border-red-500/20 transition-colors"
            >
              <LogOut size={14} aria-hidden="true" />
            </button>
        
          </div>
        </header>

        {/* ── STATUS BANNERS ── */}
        <AnimatePresence>
          {(oauthError || connected) && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="px-6 lg:px-8 pt-4">
              
              {connected && (
                <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-4 py-3 text-sm text-emerald-300">
                  <div className="w-2 h-2 rounded-full bg-emerald-400" />
                  Shopify store connected: <span className="font-bold">{connectedShop}</span>
                </div>
              )}
              {oauthError && (
                <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 text-sm text-red-300">
                  {oauthError === "invalid_hmac" ? "Shopify verification failed." :
                   oauthError === "token_exchange_failed" ? "Shopify login failed." :
                   oauthError === "missing_params" ? "Missing OAuth parameters." :
                   "OAuth error. Please try again."}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {syncMessage && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="px-6 lg:px-8 pt-3">
              <div className="flex items-center gap-2 bg-indigo-500/10 border border-indigo-500/20 rounded-xl px-4 py-2.5 text-sm text-indigo-300">
                <RefreshCw size={13} className="animate-spin" /> {syncMessage}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── ANALYZING OVERLAY ── */}
        <AnimatePresence>
          {analyzing && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center"
            >
              <div className="bg-[#0d0d14] border border-white/10 rounded-3xl p-12 text-center max-w-sm mx-4">
                <div className="relative w-20 h-20 mx-auto mb-6">
                  <div className="absolute inset-0 bg-indigo-500/20 rounded-full blur-xl animate-pulse" />
                  <div className="relative w-20 h-20 bg-indigo-500/10 border border-indigo-500/20 rounded-3xl flex items-center justify-center">
                    <Loader2 size={36} className="text-indigo-400 animate-spin" />
                  </div>
                </div>
                <h3 className="text-xl font-black text-white mb-2">Running AI Analysis</h3>
                <p className="text-slate-400 text-sm">Training ML models on your data...</p>
                <p className="text-slate-600 text-xs mt-3">This takes Few Minutes</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── CONTENT ── */}
        <div className="p-4 lg:p-8 max-w-7xl mx-auto pb-8">
          {!usageLoaded ? (
            <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
              <Loader2 size={28} className="text-indigo-400 animate-spin mb-4" />
              <p className="text-slate-400 text-sm">
                {usageError || "Loading your account access…"}
              </p>
              {usageError && (
                <button
                  onClick={() => {
                    if (userId) void loadUsage(userId);
                  }}
                  className="mt-5 px-5 py-2.5 rounded-xl bg-white text-black text-sm font-black"
                >
                  Retry
                </button>
              )}
            </div>
          ) : upgraded && (billingActivating || billingActivationMessage) ? (
            <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-5">
                <Loader2 size={28} className="text-emerald-400 animate-spin" />
              </div>
              <h3 className="text-xl font-black text-white mb-2">
                Activating your {upgradedPlan === "pro" ? "Pro" : "Starter"} plan
              </h3>
              <p className="text-slate-400 text-sm max-w-sm leading-relaxed">
                {billingActivationMessage || "Confirming your payment…"}
              </p>
              {!billingActivating && (
                <button
                  onClick={() => {
                    if (userId) void loadUsage(userId);
                  }}
                  className="mt-5 px-5 py-2.5 rounded-xl bg-white text-black text-sm font-black"
                >
                  Check again
                </button>
              )}
            </div>
          ) : !hasProductAccess ? (
            <TrialExpiredWall onUpgradeClick={() => setShowUpgrade(true)} />
          ) : reportsLoading && reports.length === 0 ? (
            <DashboardSkeleton />
          ) : !selectedReport && reports.length === 0 && reportsError ? (
            <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
              <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-5">
                <AlertTriangle size={28} className="text-red-400" />
              </div>
              <h3 className="text-xl font-black text-white mb-2">Reports could not be loaded</h3>
              <p className="text-slate-500 text-sm max-w-md mb-5">{reportsError}</p>
              <button
                onClick={() => {
                  if (userId) void loadReports(userId);
                }}
                className="px-5 py-2.5 rounded-xl bg-white text-black text-sm font-black"
              >
                Retry reports
              </button>
            </div>
          ) : !selectedReport && reports.length === 0 ? (
            <EmptyState
              onConnect={connectShopify}
              onFileSelect={handleFileSelect}
              onTrySample={handleTrySampleData}
              hasStore={hasConnectedStore}
            />
          ) : !selectedReport && newAnalysisMode ? (
            <EmptyState
              onConnect={connectShopify}
              onFileSelect={(e) => {
                setNewAnalysisMode(true);
                handleFileSelect(e);
              }}
              onTrySample={handleTrySampleData}
              hasStore={hasConnectedStore}
            />
          ) : !selectedReport ? (
            <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
              {reportOpenError ? (
                <>
                  <p className="text-red-300 text-sm mb-4">{reportOpenError}</p>
                  <button
                    onClick={() => {
                      setReportOpenError("");
                      if (reports[0]?.id) {
                        void openReport(reports[0].id, reports);
                      }
                    }}
                    className="px-5 py-2.5 rounded-xl bg-white text-black text-sm font-black"
                  >
                    Open report
                  </button>
                </>
              ) : reports.length > 0 ? (
                <>
                  <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mb-5">
                    <Activity size={28} className="text-indigo-400" />
                  </div>
                  <h3 className="text-xl font-black text-white mb-2">
                    Select a report
                  </h3>
                  <p className="text-slate-500 text-sm max-w-sm">
                    Choose a report from the sidebar to open its full business intelligence view.
                  </p>
                </>
              ) : (
                <EmptyState
                  onConnect={connectShopify}
                  onFileSelect={handleFileSelect}
                  onTrySample={handleTrySampleData}
                  hasStore={hasConnectedStore}
                />
              )}
            </div>
          ) : (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">

              {/* 1. AI Briefing — text is AI-written; figures are existing report values */}
              {/* 0. AI Revenue Operator ? 3-card action layer */}
              <RevenueOperatorCards
                report={selectedReport}
                riskCount={riskCount}
                churnRisk={churnRisk}
                isPro={userPlan === "pro"}
                onUpgrade={() => setShowUpgrade(true)}
                onAskCopilot={handleAskCopilot}
              />

              <ExecutiveSummary
                summary={selectedReport.ai_summary ?? ""}
                signals={[
                  {
                    label: "Customer health",
                    value: `${healthScore.toFixed(1)}%`,
                    hint: healthStatus,
                    tone: healthScore >= 75 ? "good" : healthScore >= 50 ? "warn" : "risk",
                  },
                  {
                    label: "High-risk customers",
                    value: String(riskCount),
                    hint: `${churnRisk}% predicted churn risk`,
                    tone: riskCount > 0 ? "risk" : "good",
                  },
                  {
                    label: "Revenue forecast",
                    value: forecastGrowth > 0 ? `+${forecastGrowth}%` : forecastGrowth < 0 ? `${forecastGrowth}%` : "Stable",
                    hint: `${forecastConf} confidence`,
                    tone: forecastGrowth < 0 ? "warn" : forecastGrowth > 0 ? "good" : "neutral",
                  },
                  {
                    label: "Repeat rate",
                    value: `${repeatRate.toFixed(1)}%`,
                    hint: "Returning buyers",
                    tone: "neutral",
                  },
                ]}
              />

              {/* 1b. Discoveries — built only from existing report fields */}
              <Discoveries
                currency={currency}
                plan={userPlan}
                moneyLeaks={selectedReport.money_leaks}
                riskCount={riskCount}
                riskTotals={selectedReport.risk_comparison_totals}
                newlyAtRisk={selectedReport.newly_at_risk}
                featureImportance={selectedReport.feature_importance}
                forecast={selectedReport.forecast}
                monthlyForecast={selectedReport.monthly_revenue_forecast}
                forecastGrowth={forecastGrowth}
                forecastConfidence={forecastConf}
              />

              {/* 2. KPI Row */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                <KpiCard
                  label="7-Day Forecast"
                  value={
                    selectedReport.forecast?.some((value) => Number.isFinite(value))
                      ? selectedReport.forecast
                          .filter((value) => Number.isFinite(value))
                          .reduce((a: number, b: number) => a + b, 0)
                          .toFixed(2)
                      : toFiniteNumber(selectedReport.monthly_revenue_forecast)
                  }
                  prefix={currency}
                  sublabel={`~${currency}${(
                    (selectedReport.monthly_revenue_forecast || 0)
                  ).toLocaleString()} monthly run rate`}
                  icon={TrendingUp}
                  accentColor="text-emerald-400"
                  trend={forecastGrowth > 0 ? "up" : forecastGrowth < 0 ? "down" : "neutral"}
                /> 
                <KpiCard
                  label="Avg Order Value"
                  value={selectedReport.average_order_value || 0}
                  prefix={currency}
                  icon={Download}
                  accentColor="text-indigo-400"
                  sublabel="Revenue per order"
                />
                <KpiCard
                  label="Churn Risk"
                  value={churnRisk}
                  suffix="%"
                  icon={AlertTriangle}
                  accentColor="text-red-400"
                  sublabel={`${riskCount} customers flagged`}
                  trend={churnRisk > 20 ? "down" : "neutral"}
                />
                <KpiCard
                  label="Repeat Rate"
                  value={repeatRate}
                  suffix="%"
                  icon={RefreshCw}
                  accentColor="text-amber-400"
                  sublabel="Returning buyers"
                  trend={repeatRate > 40 ? "up" : "neutral"}
                />
              </div>

              {/* 3. Forecast Chart + Growth Drivers */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
                <Card className="xl:col-span-2">
                  <div className="flex items-start justify-between mb-5 gap-3">
                    <div>
                      <h3 className="text-base font-bold text-white">Revenue Forecast</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">Next 7 days with confidence bands</p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                      <Badge color={forecastConf === "high" ? "emerald" : forecastConf === "low" ? "red" : "amber"}>
                        {forecastConf} confidence
                      </Badge>
                      <p className="text-[11px] text-slate-500">
                        {forecastGrowth > 0 ? `+${forecastGrowth}% projected` : forecastGrowth < 0 ? `${forecastGrowth}% projected` : "Stable"}
                      </p>
                    </div>
                  </div>
                 
                  <div className="w-full min-h-[320px]">
                     <ForecastChart result={selectedReport} currency={currency} />

                    
                  </div>
                  <div className="flex items-center gap-5 mt-4 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-cyan-400 rounded-full inline-block" /> Forecast</span>
                    {(selectedReport.forecast_upper?.length ?? 0) > 0 && (selectedReport.forecast_lower?.length ?? 0) > 0 && (
                      <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 border-t border-dashed border-cyan-300 inline-block" /> Confidence bounds</span>
                    )}
                  </div>
                </Card>

                <GrowthDrivers features={selectedReport.feature_importance} />
              </div>

              {/* 5. Customer Intelligence */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <CustomerRisk
                  customers={selectedReport.customer_segments?.risky || []}
                  wonBack={selectedReport.won_back_customers || []}
                  newlyAtRisk={selectedReport.newly_at_risk || []}
                  stillAtRisk={selectedReport.still_at_risk || []}
                  totalHighRiskCount={
                    selectedReport.customers?.total_high_risk ??
                    selectedReport.retention_metrics?.high_risk_customers
                  }
                  comparisonTotals={selectedReport.risk_comparison_totals}
                />
                <VipCustomers
                  customers={selectedReport.customer_segments?.loyal || []}
                  currency={currency}
                  plan={userPlan}
                  onUpgradeClick={() => setShowUpgrade(true)}
                />
              </div>
              {(selectedReport.money_leaks?.length ?? 0) > 0 && (
                <MoneyLeaks
                  leaks={selectedReport.money_leaks || []}
                  plan={userPlan}
                  onUpgradeClick={() => setShowUpgrade(true)}
                />
              )}
              
              {/* 7. Period Comparison */}
              <ComparePanel current={selectedReport} previous={comparisonReport}  currency={currency} />

              {/* 8. AI Copilot */}
              <div id="ai-copilot" className="scroll-mt-24" />
              <div id="ai-copilot-section">
              <AICopilot
                key={selectedReport.session_id || selectedReport.id || "selected-report"}
                report={selectedReport}
                reportId={selectedReport.id || selectedReport.session_id || ""}
                plan={userPlan}
                onQAUpdate={(qa) => setSavedQA(qa)}
                externalPrompt={copilotPrompt}
                onUpgradeClick={() => setShowUpgrade(true)}
              />
              </div>
            </motion.div>
          )}
        </div>
      </main>
    </div>
  );
}