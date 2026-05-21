"use client";

import { AlertTriangle } from "lucide-react";

interface MoneyLeak {
  severity: string;
  title: string;
  message: string;
}

export default function MoneyLeaks({
  leaks,
}: {
  leaks: MoneyLeak[];
}) {
  return (
    <div
      className="
      bg-white/[0.03]
      border border-white/[0.06]
      rounded-2xl
      p-6
      "
    >
      <h3 className="text-lg font-bold text-white mb-1">
        Money Leaks
      </h3>

      <p className="text-xs text-slate-500 mb-6">
        AI-detected business risks
      </p>

      <div className="space-y-3">

        {leaks?.length > 0 ? (

          leaks.map((leak, i) => (

            <div
              key={i}
              className={`p-3 rounded-xl border ${
                leak.severity === "high"
                  ? "border-red-500/20 bg-red-500/5"
                  : leak.severity === "medium"
                  ? "border-amber-500/20 bg-amber-500/5"
                  : "border-emerald-500/20 bg-emerald-500/5"
              }`}
            >

              <div className="flex items-start gap-2">

                <AlertTriangle
                  size={14}
                  className={
                    leak.severity === "high"
                      ? "text-red-400"
                      : leak.severity === "medium"
                      ? "text-amber-400"
                      : "text-emerald-400"
                  }
                />

                <div>

                  <p className="text-xs font-bold text-white">
                    {leak.title}
                  </p>

                  <p className="
                    text-[11px]
                    text-slate-400
                    mt-0.5
                    leading-relaxed
                  ">
                    {leak.message}
                  </p>

                </div>

              </div>

            </div>
          ))

        ) : (

          <div className="
            p-4
            rounded-xl
            bg-emerald-500/5
            border border-emerald-500/20
            text-sm
            text-emerald-300
          ">

            No critical revenue leaks detected.

          </div>
        )}

      </div>
    </div>
  );
}