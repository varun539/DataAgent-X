"use client";

import { Zap } from "lucide-react";

interface ExecutiveSummaryProps {
  summary: string;
}

export default function ExecutiveSummary({
  summary,
}: ExecutiveSummaryProps) {

  return (

    <div
      className="
      flex
      items-start
      gap-4
      bg-white/[0.03]
      border border-white/[0.06]
      rounded-2xl
      p-6
    "
    >

      <div
        className="
        w-12
        h-12
        rounded-xl
        bg-indigo-500/10
        flex
        items-center
        justify-center
        shrink-0
      "
      >

        <Zap
          size={24}
          className="text-indigo-400"
        />

      </div>

      <div className="flex-1 min-w-0">

        <div
          className="
          inline-flex
          items-center
          px-3
          py-1
          rounded-full
          bg-indigo-500/10
          border border-indigo-500/20
          text-indigo-300
          text-xs
          font-bold
        "
        >

          Executive Summary

        </div>

        <p
          className="
          mt-4
          text-slate-200
          leading-relaxed
          text-lg
          break-words
          overflow-hidden
        "
        >

          {summary ||
            "No executive summary available."}

        </p>

      </div>

    </div>
  );
}