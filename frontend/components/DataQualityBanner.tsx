// components/DataQualityBanner.tsx
// Shows data quality feedback after CSV upload
// Place this component right above the dashboard KPI cards
// Usage: <DataQualityBanner rowCount={result.total_orders} dateRangeDays={result.date_range_days} />

"use client";

import { AlertTriangle, CheckCircle2, Info, TrendingUp, X } from "lucide-react";
import { useState } from "react";

interface DataQualityBannerProps {
  rowCount: number;        // total orders in uploaded data
  dateRangeDays?: number;  // how many days the data spans
  onDismiss?: () => void;
}

type QualityLevel = "error" | "warning" | "good" | "excellent";

function getQuality(rowCount: number, dateRangeDays?: number): {
  level: QualityLevel;
  score: number;
  title: string;
  message: string;
  tip: string;
  color: string;
  bgColor: string;
  borderColor: string;
  barColor: string;
} {
  // Excellent: 500+ orders, 6+ months
  if (rowCount >= 500 && (dateRangeDays || 0) >= 180) {
    return {
      level: "excellent",
      score: 100,
      title: "Excellent data quality",
      message: `${rowCount.toLocaleString()} orders detected — AI predictions are highly accurate.`,
      tip: "Your dataset is ideal. All features including VIP tracking, leaving-customer detection, and revenue forecasting are working at maximum accuracy.",
      color: "text-emerald-400",
      bgColor: "bg-emerald-500/5",
      borderColor: "border-emerald-500/20",
      barColor: "bg-emerald-400",
    };
  }

  // Good: 100-499 orders
  if (rowCount >= 100) {
    return {
      level: "good",
      score: 75,
      title: "Good data quality",
      message: `${rowCount.toLocaleString()} orders detected — results are reliable.`,
      tip: "For even better accuracy, export 6+ months of order history from Shopify. Go to Orders → Export → select date range → Download CSV.",
      color: "text-indigo-400",
      bgColor: "bg-indigo-500/5",
      borderColor: "border-indigo-500/20",
      barColor: "bg-indigo-400",
    };
  }

  // Warning: 30-99 orders
  if (rowCount >= 30) {
    return {
      level: "warning",
      score: 40,
      title: "Limited data — results may vary",
      message: `Only ${rowCount} orders detected. More data means more accurate predictions.`,
      tip: "Upload at least 3 months of order history for reliable leaving-customer detection. In Shopify: Orders → Export → Last 90 days → Download.",
      color: "text-amber-400",
      bgColor: "bg-amber-500/5",
      borderColor: "border-amber-500/20",
      barColor: "bg-amber-400",
    };
  }

  // Error: less than 30
  return {
    level: "error",
    score: 0,
    title: "Not enough data",
    message: `Only ${rowCount} orders found. Need at least 30 orders to run analysis.`,
    tip: "Export more order history from your store. In Shopify: Orders → Export → All time → Download CSV. Then re-upload.",
    color: "text-red-400",
    bgColor: "bg-red-500/5",
    borderColor: "border-red-500/20",
    barColor: "bg-red-400",
  };
}

export default function DataQualityBanner({
  rowCount,
  dateRangeDays,
  onDismiss,
}: DataQualityBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  const quality = getQuality(rowCount, dateRangeDays);

  const Icon =
    quality.level === "excellent" ? CheckCircle2 :
    quality.level === "good"      ? TrendingUp :
    quality.level === "warning"   ? AlertTriangle :
    AlertTriangle;

  const handleDismiss = () => {
    setDismissed(true);
    onDismiss?.();
  };

  return (
    <div className={`
      rounded-2xl border p-4 mb-6
      ${quality.bgColor} ${quality.borderColor}
      transition-all duration-300
    `}>
      <div className="flex items-start gap-3">

        {/* Icon */}
        <div className={`flex-shrink-0 mt-0.5 ${quality.color}`}>
          <Icon size={18} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">

          {/* Header */}
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className={`text-sm font-black ${quality.color}`}>
              {quality.title}
            </p>
            <button
              onClick={handleDismiss}
              className="text-slate-600 hover:text-slate-400 transition-colors flex-shrink-0"
            >
              <X size={14} />
            </button>
          </div>

          {/* Message */}
          <p className="text-xs text-slate-400 mb-3">
            {quality.message}
          </p>

          {/* Quality bar */}
          <div className="mb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] text-slate-600 uppercase tracking-widest font-bold">
                Data Quality
              </span>
              <span className={`text-[10px] font-black ${quality.color}`}>
                {quality.level === "excellent" ? "100%" :
                 quality.level === "good"      ? "75%" :
                 quality.level === "warning"   ? "40%" : "Low"}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${quality.barColor}`}
                style={{ width: `${quality.score}%` }}
              />
            </div>
          </div>

          {/* Tip */}
          {quality.level !== "excellent" && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-white/[0.03] border border-white/[0.05]">
              <Info size={12} className="text-slate-500 flex-shrink-0 mt-0.5" />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                <strong className="text-slate-400">How to get better results: </strong>
                {quality.tip}
              </p>
            </div>
          )}

          {/* Shopify export guide for warning/error */}

              {(quality.level === "warning" || quality.level === "error") && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[10px] text-slate-500">
                    <span>📦</span> Shopify: Orders → Export → All time
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[10px] text-slate-500">
                    <span>🛒</span> WooCommerce: Reports → Orders → Export
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[10px] text-slate-500">
                    <span>🎨</span> Etsy: Shop Manager → Orders → CSV
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[10px] text-slate-500">
                    <span>📊</span> Any platform: Export orders as CSV
                  </div>
                </div>
              )}
        </div>
      </div>
    </div>
  );
}
