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

/**
 * Discoveries: a prioritized feed built ONLY from fields that already exist in
 * the report. Nothing here is invented, estimated or recalculated — titles and
 * messages from the backend are shown as-is, and every item says where it came from.
 * "Ask the Copilot" pre-fills a question; the person decides whether to send it.
 */

type Tone = "risk" | "warn" | "good" | "info";

interface RiskCustomer {
  id: string;
  reason?: string;
  inactive_days?: number;
}

interface DiscoveriesProps {
  currency: string;
  plan: string;
  moneyLeaks?: Array<{ severity: string; title: string; message: string }>;
  riskCount: number;
  riskTotals?: { newly_at_risk?: number; still_at_risk?: number; won_back?: number };
  newlyAtRisk?: RiskCustomer[];
  featureImportance?: Array<[string, number] | { feature: string; importance: number }>;
  forecast?: number[];
  monthlyForecast?: number;
  forecastGrowth: number;
  forecastConfidence: "high" | "medium" | "low";
  /** id of the element to scroll to for "Ask the Copilot". */
  askTargetId?: string;
  /** Hide the "Ask the Copilot" buttons on pages that have no Copilot. */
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
  /** Question pre-filled into the Copilot input. */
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

const GROUPS: Array<{ key: string; title: string; note: string; tones: Tone[] }> = [
  { key: "attention", title: "Needs attention", note: "Highest-severity items first", tones: ["risk"] },
  { key: "watch", title: "Worth watching", note: "Not urgent, but moving", tones: ["warn"] },
  { key: "signals", title: "Working in your favor", note: "Positive movement and key drivers", tones: ["good", "info"] },
];

// Severity strings come from the backend; map them the same way the
// existing Money Leaks card does (red / amber / green).
function leakTone(severity: string): Tone {
  const s = (severity || "").toLowerCase();
  if (/(high|critical|severe|red)/.test(s)) return "risk";
  if (/(med|moder|warn|amber)/.test(s)) return "warn";
  return "info";
}

function plural(n: number, one: string, many: string) {
  return n === 1 ? one : many;
}

function buildDiscoveries(p: DiscoveriesProps): Discovery[] {
  const out: Discovery[] = [];

  // 1. Money leaks (rule-detected). Skipped on the free plan so locked
  //    content is never exposed; the gated Money Leaks card still shows below.
  if ((p.plan || "").toLowerCase() !== "free") {
    (p.moneyLeaks ?? []).forEach((leak, i) => {
      out.push({
        id: `leak-${i}`,
        tone: leakTone(leak.severity),
        icon: Droplets,
        kind: "rule",
        title: leak.title,
        body: leak.message,
        source: "Found by rule-based checks on your order data",
        question: `Explain this revenue leak: ${leak.title}. What should I do about it?`,
      });
    });
  }

  // 2. Customers newly flagged at risk (from the existing comparison)
  const newly = p.riskTotals?.newly_at_risk ?? p.newlyAtRisk?.length ?? 0;
  if (newly > 0) {
    out.push({
      id: "newly-at-risk",
      tone: "risk",
      icon: AlertTriangle,
      kind: "model",
      title: `${newly} ${plural(newly, "customer is", "customers are")} newly flagged as at risk`,
      evidence: (p.newlyAtRisk ?? []).slice(0, 3).map((c) => {
        const bits = [c.reason, typeof c.inactive_days === "number" ? `${c.inactive_days} days inactive` : ""]
          .filter(Boolean)
          .join(" · ");
        return bits ? `${c.id}: ${bits}` : c.id;
      }),
      source: "Churn model output, compared with your previous report",
      question: "Which customers should I prioritize for retention, and why were they flagged?",
    });
  } else if (p.riskCount > 0) {
    out.push({
      id: "high-risk",
      tone: "warn",
      icon: AlertTriangle,
      kind: "model",
      title: `${p.riskCount} ${plural(p.riskCount, "customer is", "customers are")} flagged as high risk`,
      source: "Churn model output",
      question: "Which customers are at risk of churning?",
    });
  }

  // 3. Customers no longer flagged
  const wonBack = p.riskTotals?.won_back ?? 0;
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

  // 4. Forecast direction (same figures the KPI cards use)
  if (Number.isFinite(p.forecastGrowth) && p.forecastGrowth !== 0) {
    const weekTotal = p.forecast?.length
      ? p.forecast.reduce((a, b) => a + b, 0)
      : null;
    const evidence: string[] = [];
    if (weekTotal !== null) {
      evidence.push(
        `7-day total: ${p.currency}${weekTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
      );
    }
    if (p.monthlyForecast) {
      evidence.push(`About ${p.currency}${p.monthlyForecast.toLocaleString()} monthly run rate`);
    }
    out.push({
      id: "forecast",
      tone: p.forecastGrowth < 0 ? "warn" : "good",
      icon: TrendingUp,
      kind: "model",
      title: `Revenue forecast: ${p.forecastGrowth > 0 ? "+" : ""}${p.forecastGrowth}% projected`,
      body: `Forecast confidence: ${p.forecastConfidence}.`,
      evidence,
      source: "Forecasting model",
      question: "What is driving my revenue forecast?",
    });
  }

  // 5. Top feature-importance signal (same math as the Growth Drivers card)
  const first = p.featureImportance?.[0];
  if (first) {
    const name = Array.isArray(first) ? first[0] : first.feature || "Unknown";
    const val = Array.isArray(first) ? Number(first[1]) : Number(first.importance || 0);
    const pct = Math.min(val * 100, 100);
    if (Number.isFinite(pct) && pct > 0) {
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
        <h2 id="discoveries-heading" className="font-display text-xl font-bold text-white">
          What stands out
        </h2>
        <p className="text-sm text-slate-500">
          {items.length} {plural(items.length, "item", "items")} surfaced from this report
        </p>
      </div>

      <div className="mt-4 space-y-7">
        {GROUPS.map((g) => {
          const group = items.filter((d) => g.tones.includes(d.tone));
          if (group.length === 0) return null;
          return (
            <div key={g.key}>
              <div className="mb-2 flex items-baseline gap-3">
                <h3 className="text-sm font-semibold text-slate-200">{g.title}</h3>
                <span className="text-xs text-slate-600">{g.note}</span>
              </div>

              <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.07] bg-[#0E1424]">
                {group.map((d) => {
                  const Icon = d.icon;
                  return (
                    <li
                      key={d.id}
                      className={`flex gap-4 border-l-2 p-4 sm:p-5 ${TONE_RULE[d.tone]}`}
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${TONE_ICON[d.tone]}`}
                      >
                        <Icon size={16} aria-hidden="true" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-white">{d.title}</p>
                          <ProvenanceTag kind={d.kind} />
                        </div>

                        {d.body && (
                          <p className="mt-1 break-words text-sm leading-relaxed text-slate-300">
                            {d.body}
                          </p>
                        )}

                        {d.evidence && d.evidence.length > 0 && (
                          <ul className="mt-2 space-y-1">
                            {d.evidence.map((e, i) => (
                              <li
                                key={i}
                                className="break-words text-sm tabular-nums text-slate-400"
                              >
                                {e}
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-slate-600">{d.source}</p>
                          {props.showAsk !== false && (
                            <button
                              type="button"
                              onClick={() =>
                                askCopilot(d.question, props.askTargetId ?? "ai-copilot", !reduce)
                              }
                              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-violet-300 transition-colors hover:bg-violet-500/10"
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
