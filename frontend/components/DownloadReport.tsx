"use client";

import { useState } from "react";
import { Download, Loader2, Lock } from "lucide-react";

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
  const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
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
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href     = url;
      a.download = `dataagentx-report-${reportId.slice(0, 8)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("PDF download failed:", err);
      alert("Download failed. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <button
      onClick={handleDownload}
      disabled={downloading}
      title={canDownload ? "Download PDF report" : "Upgrade to download"}
      className={`
        flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold
        transition-all disabled:opacity-50
        ${canDownload
          ? "bg-white/[0.03] border border-white/[0.06] text-slate-400 hover:bg-white/[0.08] hover:text-white hover:border-white/[0.12]"
          : "bg-white/[0.02] border border-white/[0.04] text-slate-600 hover:border-amber-500/20 hover:text-amber-400"
        }
      `}
    >
      {downloading ? (
        <Loader2 size={11} className="animate-spin" />
      ) : canDownload ? (
        <Download size={11} />
      ) : (
        <Lock size={11} />
      )}
      {downloading ? "Downloading..." : canDownload ? "PDF" : "PDF ↑"}
    </button>
  );
}
