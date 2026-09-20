"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle,
  Sparkles,
  FileText,
  Lock,
} from "lucide-react";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
).replace(/\/$/, "");

import { supabase } from "@/lib/supabase";

// ─────────────────────────────────────────────
// STRICT TYPES
// ─────────────────────────────────────────────
interface ModelResult {
  model: string;
  cv_mean: number;
  cv_std: number;
  train_score: number;
  test_score: number;
  overfitting_gap: number;
}

interface AnalysisResult {
  session_id: string;
  model: string;
  target: string;
  problem_type: string;
  industry: string;
  confidence: "high" | "medium" | "low";
  rows: number;
  metrics: { 
    cv_mean: number; 
    test_score: number; 
    overfitting_gap: number; 
    all_models?: ModelResult[]; 
  };
  feature_importance: [string, number][];
  insights: string[];
  recommendations: string[];
  ai_summary: string;
}

const fmt = (v: number | string | null | undefined, d = 3) => v != null ? Number(v).toFixed(d) : "—";

const CONF = {
  high:   { cls: "text-emerald-400", label: "Reliable", icon: CheckCircle },
  medium: { cls: "text-amber-400",  label: "Moderate", icon: AlertTriangle },
  low:    { cls: "text-red-400",    label: "Risky",    icon: AlertTriangle },
};

// ─────────────────────────────────────────────
// COMPONENTS
// ─────────────────────────────────────────────
function KPI({ label, value, sub, subCls = "text-slate-500", delay = 0 }: { label: string, value: ReactNode, sub?: string, subCls?: string, delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.5 }} className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5">
      <div className="text-[11px] text-slate-500 mb-2 tracking-widest uppercase font-semibold">{label}</div>
      <div className="text-3xl font-bold font-mono text-white tracking-tight">{value}</div>
      {sub && <div className={`text-[12px] mt-2 font-medium ${subCls}`}>{sub}</div>}
    </motion.div>
  );
}

// ─────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────
export default function SharedReport() {
  // 🔥 Strict typing for the URL parameter! No more 'any' errors.
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!params?.id) return;

    let cancelled = false;

    const fetchSecureReport = async () => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session?.access_token) {
          if (!cancelled) {
            router.replace(
              `/login?next=${encodeURIComponent(`/report/${params.id}`)}`
            );
          }
          return;
        }

        const headers = {
          Accept: "application/json",
          Authorization: `Bearer ${session.access_token}`,
        };

        // Access-first: never request report data before account access
        // has been verified.
        const usageResponse = await fetch(
          `${API_URL}/analyze/usage/${encodeURIComponent(session.user.id)}`,
          {
            method: "GET",
            headers,
            cache: "no-store",
          },
        );

        if (!usageResponse.ok) {
          const detail = await usageResponse
            .json()
            .catch(() => ({}));

          if (usageResponse.status === 401) {
            if (!cancelled) {
              router.replace(
                `/login?next=${encodeURIComponent(`/report/${params.id}`)}`
              );
            }
            return;
          }

          if (
            usageResponse.status === 403 ||
            /trial.*ended/i.test(
              typeof detail?.detail === "string"
                ? detail.detail
                : detail?.detail?.message || ""
            ) ||
            /product_locked/i.test(
              typeof detail?.detail === "string"
                ? detail.detail
                : detail?.detail?.message || ""
            )
          ) {
            if (!cancelled) {
              setResult(null);
              setError("");
              setLoading(false);
            }
            return;
          }

          throw new Error(
            typeof detail?.detail === "string"
              ? detail.detail
              : detail?.detail?.message ||
                `Unable to verify account access (${usageResponse.status})`,
          );
        }

        const access = await usageResponse.json();

        if (
          access?.product_locked === true ||
          access?.trial_expired === true
        ) {
          if (!cancelled) {
            setResult(null);
            setError("");
            setLoading(false);
          }
          return;
        }

        // Correct protected backend route.
        const reportResponse = await fetch(
          `${API_URL}/analyze/report/${encodeURIComponent(params.id)}`,
          {
            method: "GET",
            headers,
            cache: "no-store",
          },
        );

        if (!reportResponse.ok) {
          const detail = await reportResponse
            .json()
            .catch(() => ({}));

          const message =
            typeof detail?.detail === "string"
              ? detail.detail
              : detail?.detail?.message ||
                `Report request failed (${reportResponse.status})`;

          if (
            reportResponse.status === 401 ||
            /authentication session expired/i.test(message)
          ) {
            if (!cancelled) {
              router.replace(
                `/login?next=${encodeURIComponent(`/report/${params.id}`)}`
              );
            }
            return;
          }

          if (
            reportResponse.status === 403 ||
            /trial.*ended/i.test(message) ||
            /product_locked/i.test(message) ||
            /choose a paid plan/i.test(message) ||
            /access.*locked/i.test(message)
          ) {
            if (!cancelled) {
              setResult(null);
              setError("");
              setLoading(false);
            }
            return;
          }

          throw new Error(message);
        }

        const data = await reportResponse.json();

        if (!cancelled) {
          setResult(data);
          setError("");
          setLoading(false);
        }
      } catch (e) {
        if (cancelled) return;

        setError(
          e instanceof Error
            ? e.message
            : "Unable to load this report.",
        );
        setLoading(false);
      }
    };

    void fetchSecureReport();

    return () => {
      cancelled = true;
    };
  }, [params?.id, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#050507] text-white">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-slate-400 font-mono">Loading secure report...</p>
        </div>
      </div>
    );
  }

  if (!result && !error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#050507] text-white px-4">
        <div className="bg-white/[0.02] border border-white/[0.06] p-8 rounded-2xl max-w-md text-center">
          <div className="relative mx-auto mb-6 w-16 h-16 flex items-center justify-center">
            <div className="absolute inset-0 bg-red-500/10 blur-2xl rounded-full" />
            <div className="relative w-16 h-16 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-center">
              <Lock size={28} className="text-slate-400" />
            </div>
          </div>

          <h2 className="text-xl font-semibold mb-2">
            Your free trial has ended
          </h2>

          <p className="text-slate-400 text-sm leading-relaxed mb-6">
            Saved reports are locked after the 7-day free trial.
            Upgrade your DataAgent X plan to access them again.
          </p>

          <button
            onClick={() => router.push("/dashboard")}
            className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm transition-colors"
          >
            Go to dashboard →
          </button>
        </div>
      </div>
    );
  }

  if (error || !result) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#050507] text-white">
        <div className="bg-white/[0.02] border border-white/[0.05] p-8 rounded-2xl max-w-md text-center">
          <AlertTriangle size={48} className="text-red-400 mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Report Unavailable</h2>
          <p className="text-slate-400 text-sm">{error || "This analysis session may have expired."}</p>
        </div>
      </div>
    );
  }

  const conf = CONF[result.confidence] ?? CONF.medium;
  const gap = result.metrics.overfitting_gap ?? 0;
  const maxImp = Math.max(Number(result.feature_importance?.[0]?.[1] ?? 1), 1e-9);

  return (
    <div className="min-h-screen bg-[#050507] text-white overflow-hidden font-sans">
      {/* Background Gradients */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none opacity-40" />

      {/* Header */}
      <header className="h-20 border-b border-white/[0.05] flex items-center justify-between px-8 max-w-6xl mx-auto relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center font-bold shadow-lg shadow-indigo-500/20">DX</div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">DataAgent X Report</h1>
            <p className="text-[11px] text-slate-500 font-mono tracking-widest uppercase">Target: {result.target}</p>
          </div>
        </div>
        <div className="flex gap-3">
          <button
            onClick={async () => {
              try {
                const {
                  data: { session },
                } = await supabase.auth.getSession();

                if (!session?.access_token) {
                  router.replace("/login");
                  return;
                }

                const response = await fetch(
                  `${API_URL}/export/pdf/${encodeURIComponent(params.id)}`,
                  {
                    method: "GET",
                    headers: {
                      Accept: "application/pdf",
                      Authorization: `Bearer ${session.access_token}`,
                    },
                    cache: "no-store",
                  },
                );

                if (!response.ok) {
                  if (response.status === 401) {
                    router.replace(
                      `/login?next=${encodeURIComponent(`/report/${params.id}`)}`
                    );
                    return;
                  }

                  if (response.status === 403) {
                    setResult(null);
                    setError("");
                    setLoading(false);
                    return;
                  }

                  const detail = await response
                    .json()
                    .catch(() => ({}));

                  throw new Error(
                    typeof detail?.detail === "string"
                      ? detail.detail
                      : detail?.detail?.message ||
                        `PDF export failed (${response.status})`,
                  );
                }

                const blob = await response.blob();
                const objectUrl = window.URL.createObjectURL(blob);
                const anchor = document.createElement("a");

                anchor.href = objectUrl;
                anchor.download =
                  `dataagentx-report-${params.id.slice(0, 8)}.pdf`;

                document.body.appendChild(anchor);
                anchor.click();
                anchor.remove();

                window.setTimeout(() => {
                  window.URL.revokeObjectURL(objectUrl);
                }, 1000);
              } catch (error) {
                setError(
                  error instanceof Error
                    ? error.message
                    : "Unable to export this report.",
                );
              }
            }}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white rounded-lg transition-all shadow-lg shadow-indigo-500/20"
          >
            <FileText size={16} /> PDF Report
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto p-8 relative z-10 space-y-8 pb-20">
        
        {/* Executive Summary */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden bg-gradient-to-r from-indigo-900/40 to-purple-900/20 border border-indigo-500/30 rounded-2xl p-8 shadow-lg shadow-indigo-500/10">
          <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-indigo-400 to-purple-400" />
          <div className="flex items-start gap-4">
            <div className="p-3 bg-indigo-500/20 rounded-xl"><Sparkles className="text-indigo-400" size={24} /></div>
            <div>
              <div className="text-xs text-indigo-300 font-mono tracking-widest mb-3 font-semibold">EXECUTIVE SUMMARY</div>
              <p className="text-base text-slate-200 leading-relaxed max-w-4xl">{result.ai_summary}</p>
            </div>
          </div>
        </motion.div>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <KPI label="Model Accuracy" value={fmt(result.metrics.test_score)} sub={conf.label} subCls={conf.cls} delay={0.1} />
          <KPI label="Cross-Validation" value={fmt(result.metrics.cv_mean)} sub="Robustness check" subCls="text-slate-500" delay={0.2} />
          <KPI label="Overfit Risk" value={fmt(gap)} sub={gap < 0.08 ? "Healthy" : "Watch closely"} subCls={gap < 0.08 ? "text-emerald-400" : "text-amber-400"} delay={0.3} />
          <KPI label="Algorithm" value={result.model?.replace("Regressor","").replace("Classifier","") ?? "—"} sub={result.problem_type} subCls="text-indigo-400" delay={0.4} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Feature Importance */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }} className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-6">
            <h3 className="text-lg font-semibold text-white mb-6">Top Drivers (SHAP)</h3>
            <div className="space-y-4">
              {result.feature_importance?.slice(0, 7).map(([name, val], i) => {
                const pct = Math.round((val / maxImp) * 100);
                return (
                  <div key={name} className="flex items-center gap-4">
                    <span className="w-28 text-xs text-slate-400 font-medium truncate" title={name}>{name}</span>
                    <div className="flex-1 h-2 bg-white/5 rounded-full overflow-hidden">
                      <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1, delay: 0.5 + (i * 0.1) }} className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full" />
                    </div>
                    <span className="w-10 text-xs text-slate-500 font-mono text-right">{(val*100).toFixed(0)}%</span>
                  </div>
                );
              })}
            </div>
          </motion.div>

          {/* Action Plan */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }} className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <h3 className="text-lg font-semibold text-white mb-4">Strategic Action Plan</h3>
              <div className="space-y-4">
                {result.recommendations?.map((rec, i) => (
                  <div key={i} className="flex items-start gap-3 bg-white/[0.02] border border-white/[0.04] rounded-xl p-4">
                    <div className="mt-1 w-2 h-2 rounded-full bg-purple-500 flex-shrink-0" />
                    <p className="text-sm text-slate-300 leading-relaxed">{rec}</p>
                  </div>
                ))}
              </div>
            </div>
            
            <div className="mt-8 pt-6 border-t border-white/[0.05] text-center">
              <p className="text-xs text-slate-500 mb-3">Want to run your own data?</p>
              <button onClick={() => window.location.href = '/dashboard'} className="text-sm text-indigo-400 hover:text-indigo-300 font-medium transition-colors">
                Try DataAgent X →
              </button>
            </div>
          </motion.div>
        </div>

      </main>
    </div>
  );
}
