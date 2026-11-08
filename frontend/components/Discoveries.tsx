"use client";

import {
  AlertTriangle,
  Droplets,
  MessageSquare,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useReducedMotion } from "framer-motion";
import ProvenanceTag, { type Provenance } from "@/components/ui/ProvenanceTag";
import { askCopilot } from "@/lib/copilotEvents";

type Tone = "risk" | "warn" | "good" | "info";
type ForecastConfidence = "high" | "medium" | "low";

interface RiskCustomer {
  id: string;
  reason?: string;
  inactive_days?: number;
}

interface MoneyLeak {
  severity: string;
  title: string;
  message: string;
}

interface DiscoveriesProps {
  currency: string;
  plan: string;
  moneyLeaks?: MoneyLeak[];
  riskCount: number;
  riskTotals?: {
    newly_at_risk?: number;
    still_at_risk?: number;
    won_back?: number;
  };
  newlyAtRisk?: RiskCustomer[];
  featureImportance?: Array<
    [string, number] | { feature: string; importance: number }
  >;
  forecast?: number[];
  monthlyForecast?: number;
  forecastGrowth: number;
  forecastConfidence: ForecastConfidence;
  askTargetId?: string;
  showAsk?: boolean;
}

interface Discovery {
  id: string;
  tone: Tone;
  icon: LucideIcon;
  kind: Provenance;
  title: string;
  body?: string;
  evidence?: string[];
  source: string;
  question: string;
}

const TONE_RULE: Record<Tone, string> = {
  risk: "border-red-500/70",
  warn: "border-amber-400/70",
  good: "border-emerald-400/70",
  info: "border-cyan-400/60",
};

const TONE_ICON: Record<Tone, string> = {
  risk: "text-red-300 bg-red-500/10",
  warn: "text-amber-300 bg-amber-400/10",
  good: "text-emerald-300 bg-emerald-400/10",
  info: "text-cyan-300 bg-cyan-400/10",
};

const GROUPS: Array<{
  key: string;
  title: string;
  note: string;
  tones: Tone[];
}> = [
  {
    key: "attention",
    title: "Needs attention",
    note: "Highest-severity items first",
    tones: ["risk"],
  },
  {
    key: "watch",
    title: "Worth watching",
    note: "Not urgent, but worth reviewing",
    tones: ["warn"],
  },
  {
    key: "signals",
    title: "Working in your favor",
    note: "Positive movement and key drivers",
    tones: ["good", "info"],
  },
];

function finiteNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function safeCount(value: unknown, fallback = 0): number {
  const n = finiteNumber(value);
  return n !== null && n >= 0 ? Math.floor(n) : fallback;
}

function safeCurrency(value: string | undefined): string {
  return typeof value === "string" && value.trim() ? value.trim() : "$";
}

function normalizeConfidence(value: unknown): ForecastConfidence {
  return value === "high" || value === "low" || value === "medium"
    ? value
    : "medium";
}

// Backend leak severities are high, medium, and low. Unknown values are
// deliberately treated as warnings rather than being presented as harmless.
function leakTone(severity: string): Tone {
  const s = String(severity || "").trim().toLowerCase();
  if (/^(high|critical|severe|red)$/.test(s)) return "risk";
  if (/^(medium|moderate|warning|warn|amber)$/.test(s)) return "warn";
  if (s === "low") return "good";
  return "warn";
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function buildDiscoveries(p: DiscoveriesProps): Discovery[] {
  const out: Discovery[] = [];
  const plan = String(p.plan || "").trim().toLowerCase();
  // Fail closed: only explicitly recognized paid plans may surface real
  // Money Leak findings here. Active trials are mapped to "pro" upstream.
  const canViewPaidData = plan === "starter" || plan === "pro";
  const currency = safeCurrency(p.currency);

  if (canViewPaidData) {
    (p.moneyLeaks ?? []).forEach((leak, i) => {
      if (!leak || typeof leak !== "object") return;
      const title = String(leak.title || "Revenue finding").trim();
      const message = String(leak.message || "").trim();
      out.push({
        id: `leak-${i}`,
        tone: leakTone(leak.severity),
        icon: Droplets,
        kind: "rule",
        title,
        body: message || undefined,
        source: "Found by rule-based checks on your order data",
        question: `Explain this revenue finding: ${title}. What should I do about it?`,
      });
    });
  }

  const newlyCount = Math.max(
    safeCount(p.riskTotals?.newly_at_risk),
    Array.isArray(p.newlyAtRisk) ? p.newlyAtRisk.length : 0,
  );
  const riskCount = safeCount(p.riskCount);

  if (newlyCount > 0) {
    const examples = (p.newlyAtRisk ?? []).slice(0, 3).map((customer) => {
      const id = String(customer?.id || "Customer");
      const days = finiteNumber(customer?.inactive_days);
      const bits = [
        customer?.reason,
        days !== null && days >= 0
          ? `${Math.floor(days)} days inactive`
          : "",
      ]
        .filter((part): part is string => typeof part === "string" && !!part.trim())
        .join(" · ");
      return bits ? `${id}: ${bits}` : id;
    });

    out.push({
      id: "newly-at-risk",
      tone: "risk",
      icon: AlertTriangle,
      kind: "model",
      title: `${newlyCount} ${plural(newlyCount, "customer is", "customers are")} newly flagged as at risk`,
      evidence: examples,
      source: "Churn model output, compared with your previous report",
      question:
        "Which customers should I prioritize for retention, and why were they flagged?",
    });
  } else if (riskCount > 0) {
    out.push({
      id: "high-risk",
      tone: "warn",
      icon: AlertTriangle,
      kind: "model",
      title: `${riskCount} ${plural(riskCount, "customer is", "customers are")} flagged as high risk`,
      source: "Churn model output",
      question: "Which customers are at risk of churning?",
    });
  }

  const wonBack = safeCount(p.riskTotals?.won_back);
  if (wonBack > 0) {
    out.push({
      id: "won-back",
      tone: "good",
      icon: Users,
      kind: "model",
      title: `${wonBack} previously at-risk ${plural(wonBack, "customer is", "customers are")} no longer flagged`,
      source: "Churn model output, compared with your previous report",
      question: "Why are some previously at-risk customers no longer flagged?",
    });
  }

  const growth = finiteNumber(p.forecastGrowth);
  if (growth !== null && growth !== 0) {
    const forecastValues = (p.forecast ?? [])
      .map(finiteNumber)
      .filter((value): value is number => value !== null);
    const weekTotal = forecastValues.length
      ? forecastValues.reduce((sum, value) => sum + Math.max(0, value), 0)
      : null;
    const monthlyForecast = finiteNumber(p.monthlyForecast);
    const evidence: string[] = [];

    if (weekTotal !== null) {
      evidence.push(
        `Forecast total: ${currency}${weekTotal.toLocaleString(undefined, {
          maximumFractionDigits: 2,
        })}`,
      );
    }
    if (monthlyForecast !== null && monthlyForecast > 0) {
      evidence.push(
        `About ${currency}${monthlyForecast.toLocaleString()} monthly run rate`,
      );
    }

    out.push({
      id: "forecast",
      tone: growth < 0 ? "warn" : "good",
      icon: TrendingUp,
      kind: "model",
      title: `Revenue forecast: ${growth > 0 ? "+" : ""}${growth}% projected`,
      body: `Forecast confidence: ${normalizeConfidence(p.forecastConfidence)}.`,
      evidence,
      source: "Forecasting model",
      question: "What is driving my revenue forecast?",
    });
  }

  const first = p.featureImportance?.[0];
  if (first) {
    const rawName = Array.isArray(first) ? first[0] : first.feature;
    const rawValue = Array.isArray(first) ? first[1] : first.importance;
    const name = typeof rawName === "string" && rawName.trim()
      ? rawName.trim()
      : "Unknown";
    const value = finiteNumber(rawValue);
    const pct = value === null ? null : Math.min(Math.max(value * 100, 0), 100);

    if (pct !== null && pct > 0) {
      const label = name.replace(/_/g, " ");
      out.push({
        id: "top-driver",
        tone: "info",
        icon: TrendingUp,
        kind: "model",
        title: `Top revenue driver: ${label}`,
        body: `Importance score ${pct.toFixed(1)}%.`,
        source: "Feature importance from the model",
        question: `Explain what ${label} means for my revenue and how I can use it.`,
      });
    }
  }

  return out;
}

export default function Discoveries(props: DiscoveriesProps) {
  const reduce = useReducedMotion();
  const items = buildDiscoveries(props);
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="discoveries-heading" className="pt-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="discoveries-heading"
          className="font-display text-xl font-bold text-white"
        >
          What stands out
        </h2>
        <p className="text-sm text-slate-500">
          {items.length} {plural(items.length, "item", "items")} surfaced from this report
        </p>
      </div>

      <div className="mt-4 space-y-7">
        {GROUPS.map((groupConfig) => {
          const group = items.filter((item) =>
            groupConfig.tones.includes(item.tone),
          );
          if (group.length === 0) return null;

          return (
            <div key={groupConfig.key}>
              <div className="mb-2 flex items-baseline gap-3">
                <h3 className="text-sm font-semibold text-slate-200">
                  {groupConfig.title}
                </h3>
                <span className="text-xs text-slate-600">
                  {groupConfig.note}
                </span>
              </div>

              <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.07] bg-[#0E1424]">
                {group.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li
                      key={item.id}
                      className={`flex gap-4 border-l-2 p-4 sm:p-5 ${TONE_RULE[item.tone]}`}
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${TONE_ICON[item.tone]}`}
                      >
                        <Icon size={16} aria-hidden="true" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-white">{item.title}</p>
                          <ProvenanceTag kind={item.kind} />
                        </div>

                        {item.body && (
                          <p className="mt-1 break-words text-sm leading-relaxed text-slate-300">
                            {item.body}
                          </p>
                        )}

                        {item.evidence && item.evidence.length > 0 && (
                          <ul className="mt-2 space-y-1">
                            {item.evidence.map((evidence, i) => (
                              <li
                                key={`${item.id}-evidence-${i}`}
                                className="break-words text-sm tabular-nums text-slate-400"
                              >
                                {evidence}
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-slate-600">{item.source}</p>
                          {props.showAsk !== false && (
                            <button
                              type="button"
                              onClick={() =>
                                askCopilot(
                                  item.question,
                                  props.askTargetId ?? "ai-copilot",
                                  !reduce,
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-violet-300 transition-colors hover:bg-violet-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
                            >
                              <MessageSquare size={12} aria-hidden="true" />
                              Ask the Copilot
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
