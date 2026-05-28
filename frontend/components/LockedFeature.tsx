"use client";

import { Lock } from "lucide-react";

interface LockedFeatureProps {
  title: string;
  description: string;
  requiredPlan: "starter" | "pro";
  onUpgrade: () => void;
  children: React.ReactNode;
}

export default function LockedFeature({
  title,
  description,
  requiredPlan,
  onUpgrade,
  children,
}: LockedFeatureProps) {
  const planColor =
    requiredPlan === "pro"
      ? "from-indigo-500/20 to-violet-500/10 border-indigo-500/25"
      : "from-slate-500/10 to-slate-500/5 border-white/[0.08]";

  const badgeColor =
    requiredPlan === "pro"
      ? "bg-indigo-500 text-white"
      : "bg-white/10 text-slate-300";

  return (
    <div className="relative rounded-2xl overflow-hidden">
      {/* Blurred content behind */}
      <div className="pointer-events-none select-none blur-sm opacity-40">
        {children}
      </div>

      {/* Lock overlay */}
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#070710]/60 backdrop-blur-[2px] rounded-2xl">
        <div
          className={`
            flex flex-col items-center gap-3 p-6 rounded-2xl
            bg-gradient-to-br ${planColor} border backdrop-blur-xl
            max-w-xs text-center mx-4
          `}
        >
          <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
            <Lock size={18} className="text-slate-400" />
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest ${badgeColor}`}
          >
            {requiredPlan === "pro" ? "Pro" : "Starter"} Feature
          </span>
          <h4 className="text-sm font-black text-white">{title}</h4>
          <p className="text-[11px] text-slate-400 leading-relaxed">{description}</p>
          <button
            onClick={onUpgrade}
            className={`
              w-full py-2.5 rounded-xl font-black text-xs transition-all
              ${
                requiredPlan === "pro"
                  ? "bg-indigo-600 hover:bg-indigo-500 text-white"
                  : "bg-white text-black hover:bg-slate-100"
              }
            `}
          >
            Upgrade to {requiredPlan === "pro" ? "Pro" : "Starter"} →
          </button>
        </div>
      </div>
    </div>
  );
}
