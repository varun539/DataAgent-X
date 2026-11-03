"use client";

import { useId, type ReactNode } from "react";
import { Lock } from "lucide-react";

interface LockedFeatureProps {
  title: string;
  description: string;
  requiredPlan: "starter" | "pro";
  onUpgrade: () => void;
  children: ReactNode;
}

export default function LockedFeature({
  title,
  description,
  requiredPlan,
  onUpgrade,
  children,
}: LockedFeatureProps) {
  const titleId = useId();
  const descriptionId = useId();
  const isPro = requiredPlan === "pro";
  const planName = isPro ? "Pro" : "Starter";

  const planColor = isPro
    ? "from-indigo-500/20 to-violet-500/10 border-indigo-500/25"
    : "from-slate-500/10 to-slate-500/5 border-white/[0.08]";

  const badgeColor = isPro
    ? "bg-indigo-500 text-white"
    : "bg-white/10 text-slate-200";

  return (
    <section
      role="region"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="relative isolate overflow-hidden rounded-2xl"
    >
      {/*
        The underlying feature is decorative preview only. It is removed from
        the accessibility tree and keyboard interaction while the lock overlay
        is active. Server-side plan checks must still protect the underlying data.
      */}
      <div
        aria-hidden="true"
        inert
        className="pointer-events-none select-none blur-sm opacity-40"
      >
        {children}
      </div>

      {/* Lock overlay */}
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl bg-[#070B14]/70 p-3 backdrop-blur-[2px]">
        <div
          className={`mx-4 flex max-w-xs flex-col items-center gap-3 rounded-2xl border bg-gradient-to-br p-6 text-center backdrop-blur-xl ${planColor}`}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5">
            <Lock
              size={18}
              className="text-slate-300"
              aria-hidden="true"
            />
          </div>

          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeColor}`}
          >
            {planName} feature
          </span>

          <h4 id={titleId} className="text-sm font-bold text-white">
            {title}
          </h4>

          <p
            id={descriptionId}
            className="text-xs leading-relaxed text-slate-300"
          >
            {description}
          </p>

          <p className="text-[11px] text-slate-500">
            This feature is locked on your current plan.
          </p>

          <button
            type="button"
            onClick={onUpgrade}
            className={`w-full rounded-xl py-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070B14] ${
              isPro
                ? "bg-indigo-600 text-white hover:bg-indigo-500"
                : "bg-white text-black hover:bg-slate-100"
            }`}
          >
            Upgrade to {planName}
          </button>
        </div>
      </div>
    </section>
  );
}
