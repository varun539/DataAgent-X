"use client";
import { useState } from "react";
import { Download, Lock, Loader2, FileText, Sparkles } from "lucide-react";

interface QAItem {
  question: string;
  answer: string;
}

interface DownloadReportProps {
  reportId: string;
  plan?: string;
  savedQA?: QAItem[];
  onUpgradeClick?: () => void;
}

export default function DownloadReport({
  reportId,
  plan = "free",
  savedQA = [],
  onUpgradeClick,
}: DownloadReportProps) {
  const [downloading, setDownloading] = useState(false);
  const [done, setDone] = useState(false);
  const API_BASE = (
    process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
  ).replace(/\/$/, "");
  const canDownload = plan === "starter" || plan === "pro";

  const handleDownload = async () => {
    if (!canDownload) {
      onUpgradeClick?.();
      return;
    }
    setDownloading(true);
    try {
      const res = await fetch(`${API_BASE}/export/pdf/${reportId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qa_pairs: savedQA }),
      });
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dataagentx-report-${reportId.slice(0, 8)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setDone(true);
      setTimeout(() => setDone(false), 3000);
    } catch (err) {
      alert("Download failed. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  if (!canDownload) {
    return (
      <button
        onClick={handleDownload}
        title="Upgrade to download PDF report"
        className="group relative flex items-center gap-2 px-4 py-2 rounded-xl
          bg-gradient-to-r from-amber-500/10 to-orange-500/10
          border border-amber-500/20 hover:border-amber-500/40
          text-amber-400/70 hover:text-amber-300
          transition-all duration-300 text-[11px] font-semibold
          hover:from-amber-500/20 hover:to-orange-500/20
          hover:shadow-[0_0_20px_rgba(245,158,11,0.15)]"
      >
        <Lock size={11} className="group-hover:rotate-12 transition-transform duration-300" />
        <span>Export PDF</span>
        <span className="ml-1 px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-400 text-[9px] font-bold tracking-wide">
          PRO
        </span>
      </button>
    );
  }

  return (
    <button
      onClick={handleDownload}
      disabled={downloading}
      title="Download your intelligence report as PDF"
      className={`
        group relative flex items-center gap-2 px-4 py-2 rounded-xl
        text-[11px] font-semibold transition-all duration-300
        disabled:opacity-60 disabled:cursor-not-allowed overflow-hidden
        ${done
          ? "bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.15)]"
          : "bg-white/[0.04] border border-white/[0.08] text-slate-300 hover:text-white hover:bg-white/[0.07] hover:border-white/[0.15] hover:shadow-[0_0_20px_rgba(99,102,241,0.15)]"
        }
      `}
    >
      {/* Shimmer on hover */}
      {!downloading && !done && (
        <span className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/[0.05] to-transparent" />
      )}

      {/* Icon */}
      <span className="relative flex items-center justify-center w-4 h-4">
        {downloading ? (
          <Loader2 size={12} className="animate-spin text-indigo-400" />
        ) : done ? (
          <Sparkles size={12} className="text-emerald-400" />
        ) : (
          <FileText
            size={12}
            className="group-hover:-translate-y-0.5 group-hover:text-indigo-400 transition-all duration-200"
          />
        )}
      </span>

      {/* Label */}
      <span className="relative">
        {downloading ? (
          <span className="flex items-center gap-1.5">
            <span>Generating</span>
            <span className="flex gap-0.5">
              <span className="w-1 h-1 rounded-full bg-indigo-400 animate-bounce [animation-delay:0ms]" />
              <span className="w-1 h-1 rounded-full bg-indigo-400 animate-bounce [animation-delay:150ms]" />
              <span className="w-1 h-1 rounded-full bg-indigo-400 animate-bounce [animation-delay:300ms]" />
            </span>
          </span>
        ) : done ? (
          "Downloaded!"
        ) : (
          "Export PDF"
        )}
      </span>

      {/* Arrow icon when idle */}
      {!downloading && !done && (
        <Download
          size={10}
          className="relative opacity-50 group-hover:opacity-100 group-hover:translate-y-0.5 transition-all duration-200"
        />
      )}
    </button>
  );
}
