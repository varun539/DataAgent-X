import { Cpu, FlaskConical, ListChecks, Sparkles, type LucideIcon } from "lucide-react";

/**
 * Where a piece of information came from.
 *  model  – ML output (forecast, churn risk, feature importance, health score)
 *  rule   – rule/heuristic detection (money leaks, risk comparison states)
 *  ai     – LLM-written text (executive summary, recommendations, Copilot)
 *  sample – illustrative preview data, NOT the user's real data
 */
export type Provenance = "model" | "rule" | "ai" | "sample";

const META: Record<
  Provenance,
  { label: string; hint: string; cls: string; Icon: LucideIcon }
> = {
  model: {
    label: "Model",
    hint: "Computed by a machine-learning model from your data",
    cls: "text-cyan-300 bg-cyan-400/10 border-cyan-400/25",
    Icon: Cpu,
  },
  rule: {
    label: "Rule-detected",
    hint: "Detected by fixed rules applied to your data",
    cls: "text-amber-300 bg-amber-400/10 border-amber-400/25",
    Icon: ListChecks,
  },
  ai: {
    label: "AI-written",
    hint: "Written by a language model",
    cls: "text-violet-300 bg-violet-400/10 border-violet-400/30",
    Icon: Sparkles,
  },
  sample: {
    label: "Sample",
    hint: "Example data, not your store",
    cls: "text-slate-300 bg-white/5 border-dashed border-white/20",
    Icon: FlaskConical,
  },
};

export default function ProvenanceTag({
  kind,
  className = "",
}: {
  kind: Provenance;
  className?: string;
}) {
  const { label, hint, cls, Icon } = META[kind];
  return (
    <span
      title={hint}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${cls} ${className}`}
    >
      <Icon size={11} aria-hidden="true" />
      {label}
      <span className="sr-only">: {hint}</span>
    </span>
  );
}


