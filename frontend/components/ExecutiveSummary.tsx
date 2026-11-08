"use client";

import { ArrowDown, Sparkles } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import ProvenanceTag from "@/components/ui/ProvenanceTag";
import { askCopilot } from "@/lib/copilotEvents";

export type SignalTone = "good" | "warn" | "risk" | "neutral";

export interface BriefingSignal {
  label: string;
  value: string;
  hint?: string;
  tone?: SignalTone;
}

interface ExecutiveSummaryProps {
  /** AI-generated text from the backend. Rendered verbatim. */
  summary: string;
  /** Existing report figures shown beside the summary (values are never changed). */
  signals?: BriefingSignal[];
  /** id of the element to scroll to for "Ask the Copilot". */
  askTargetId?: string;
  /** Hide the "Ask the Copilot" button on pages that have no Copilot. */
  showAsk?: boolean;
}

const TONE_TEXT: Record<SignalTone, string> = {
  good: "text-emerald-300",
  warn: "text-amber-300",
  risk: "text-red-300",
  neutral: "text-slate-100",
};

const TONE_DOT: Record<SignalTone, string> = {
  good: "bg-emerald-400",
  warn: "bg-amber-400",
  risk: "bg-red-400",
  neutral: "bg-slate-500",
};

export default function ExecutiveSummary({
  summary,
  signals = [],
  askTargetId = "ai-copilot",
  showAsk = true,
}: ExecutiveSummaryProps) {
  const reduce = useReducedMotion();

  // Layout only: split on line breaks so long summaries are readable.
  // The words themselves are not changed.
  const paragraphs = (summary || "")
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const onAsk = () =>
    askCopilot(
      "What are the most important things in this report, and what should I do first?",
      askTargetId,
      !reduce
    );

  return (
    <motion.section
      aria-label="AI executive briefing"
      initial={{ opacity: 0, y: reduce ? 0 : 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className="ai-panel overflow-hidden rounded-[22px]"
    >
      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* ── The AI-written briefing ── */}
        <div className="p-6 lg:p-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
              <Sparkles size={18} aria-hidden="true" />
            </span>
            <h2 className="font-display text-xl font-bold text-white">
              Your AI briefing
            </h2>
            <ProvenanceTag kind="ai" />
          </div>

          <div className="mt-5 max-w-[68ch] space-y-3 break-words">
            {paragraphs.length > 0 ? (
              paragraphs.map((p, i) => (
                <p
                  key={i}
                  className={
                    i === 0
                      ? "text-lg leading-relaxed text-slate-100"
                      : "text-base leading-relaxed text-slate-300"
                  }
                >
                  {p}
                </p>
              ))
            ) : (
              <p className="text-lg leading-relaxed text-slate-300">
                No executive summary available.
              </p>
            )}
          </div>

          {showAsk && (
            <button
              type="button"
              onClick={onAsk}
              className="mt-6 inline-flex items-center gap-2 rounded-lg border border-violet-400/30 bg-violet-500/10 px-4 py-2 text-sm font-semibold text-violet-100 transition-colors hover:bg-violet-500/20"
            >
              Ask the Copilot about this report
              <ArrowDown size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* ── The numbers (computed, not written by the LLM) ── */}
        {signals.length > 0 && (
          <div className="border-t border-white/[0.07] bg-black/20 p-6 lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-200">
                Figures behind it
              </p>
              <ProvenanceTag kind="model" />
            </div>
            <p className="mt-1 text-xs leading-snug text-slate-500">
              Calculated from your data. The text on the left is written by AI;
              these numbers are not.
            </p>

            <dl className="mt-4 divide-y divide-white/[0.06]">
              {signals.map((s) => (
                <div
                  key={s.label}
                  className="flex items-baseline justify-between gap-4 py-3"
                >
                  <div className="min-w-0">
                    <dt className="flex items-center gap-2 text-sm text-slate-400">
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${TONE_DOT[s.tone ?? "neutral"]}`}
                      />
                      {s.label}
                    </dt>
                    {s.hint && (
                      <p className="ml-3.5 mt-0.5 truncate text-xs text-slate-600">
                        {s.hint}
                      </p>
                    )}
                  </div>
                  <dd
                    className={`shrink-0 text-xl font-extrabold tabular-nums ${TONE_TEXT[s.tone ?? "neutral"]}`}
                  >
                    {s.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </motion.section>
  );
}
