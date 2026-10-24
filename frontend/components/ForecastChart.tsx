"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts";

interface AnalysisResult {
  forecast?:       number[];
  forecast_dates?: string[];
  forecast_upper?: number[];
  forecast_lower?: number[];
  metrics?: Record<string, unknown> | null;
}

// ── Formatting helpers ────────────────────────
function fmtCurrency(v: number, symbol = ""): string {
  if (v >= 10_000_000) return `${symbol}${(v / 10_000_000).toFixed(1)}Cr`;
  if (v >= 100_000)    return `${symbol}${(v / 100_000).toFixed(1)}L`;
  if (v >= 1_000)      return `${symbol}${(v / 1_000).toFixed(0)}k`;
  return `${symbol}${v.toFixed(0)}`;
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric", month: "short",
    });
  } catch {
    return iso;
  }
}

interface TooltipPayloadItem {
  dataKey?: unknown;
  value?: number | string | null | readonly (number | string)[];
}

// ── Custom tooltip ────────────────────────────
function CustomTooltip({
  active, payload, label, currency = "",
}: {
  active?: boolean;
  payload?: readonly TooltipPayloadItem[];
  label?: string | number;
  currency?: string;
}) {
  if (!active || !payload?.length) return null;

  const forecast = payload.find((p) => p.dataKey === "forecast");
  const upper    = payload.find((p) => p.dataKey === "upper");
  const lower    = payload.find((p) => p.dataKey === "lower");

  return (
    <div className="bg-[#0d0d18] border border-white/10 rounded-2xl p-4 shadow-2xl min-w-[160px]">
      <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mb-2">
        {label}
      </p>
      {forecast && (
        <div className="flex items-center justify-between gap-4 mb-1">
          <span className="text-xs text-indigo-400 font-semibold">Forecast</span>
          <span className="text-sm font-black text-white">
            {fmtCurrency(Number(forecast.value), currency)}
          </span>
        </div>
      )}
      {upper && lower && (
        <div className="flex items-center justify-between gap-4 mt-1.5 pt-1.5 border-t border-white/[0.05]">
          <span className="text-[10px] text-slate-500">Confidence</span>
          <span className="text-[10px] text-slate-400 font-mono">
            {fmtCurrency(Number(lower.value), currency)} – {fmtCurrency(Number(upper.value), currency)}
          </span>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────
export default function ForecastChart({
  result,
  currency = "",
}: {
  result: AnalysisResult;
  currency?: string;
}) {
  const metricForecast = result.metrics?.forecast;
  const rawForecast = result.forecast?.length
    ? result.forecast
    : Array.isArray(metricForecast) &&
        metricForecast.every(
          (value): value is number => typeof value === "number"
        )
      ? metricForecast
      : [];

  if (!rawForecast.length) {
    return (
      <div className="h-[260px] flex flex-col items-center justify-center gap-3 border border-dashed border-white/[0.06] rounded-xl">
        <div className="w-10 h-10 rounded-xl bg-white/[0.03] flex items-center justify-center">
          <span className="text-xl">📉</span>
        </div>
        <p className="text-slate-600 text-sm font-medium">No forecast data available</p>
        <p className="text-slate-700 text-xs">
          Run an analysis with date + revenue columns to generate forecasts
        </p>
      </div>
    );
  }

  const data = rawForecast.map((v, i) => ({
    day:      result.forecast_dates?.[i]
                ? fmtDate(result.forecast_dates[i])
                : `Day ${i + 1}`,
    forecast: Math.max(0, v),
    upper:    result.forecast_upper?.[i] != null
                ? Math.max(0, result.forecast_upper![i])
                : Math.round(v * 1.1),
    lower:    result.forecast_lower?.[i] != null
                ? Math.max(0, result.forecast_lower![i])
                : Math.round(v * 0.9),
  }));

  const allValues = data.flatMap((d) => [d.forecast, d.upper, d.lower]);
  const minVal    = Math.max(0, Math.min(...allValues) * 0.85);
  const maxVal    = Math.max(...allValues) * 1.15;
  const avg       = Math.round(data.reduce((s, d) => s + d.forecast, 0) / data.length);

  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 5, right: 8, left: 0, bottom: 5 }}>
          <defs>
            <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#6366f1" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="bandFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor="#818cf8" stopOpacity={0.12} />
              <stop offset="100%" stopColor="#818cf8" stopOpacity={0.02} />
            </linearGradient>
          </defs>

          <CartesianGrid
            strokeDasharray="3 3"
            stroke="rgba(255,255,255,0.04)"
            vertical={false}
          />

          <XAxis
            dataKey="day"
            stroke="#334155"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#475569", fontSize: 10, fontWeight: 600 }}
            dy={8}
          />

          <YAxis
            stroke="#334155"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#475569", fontSize: 10 }}
            tickFormatter={(v) => fmtCurrency(Number(v), currency)}
            domain={[minVal, maxVal]}
            width={52}
          />

          <Tooltip
            content={(props) => (
              <CustomTooltip {...props} currency={currency} />
            )}
          />

          <ReferenceLine
            y={avg}
            stroke="#fbbf24"
            strokeDasharray="4 4"
            strokeWidth={1.5}
            strokeOpacity={0.6}
          />

          <Area
            type="monotone"
            dataKey="upper"
            stroke="#818cf8"
            strokeWidth={1}
            strokeDasharray="4 4"
            strokeOpacity={0.4}
            fill="url(#bandFill)"
            dot={false}
            activeDot={false}
          />

          <Area
            type="monotone"
            dataKey="lower"
            stroke="#818cf8"
            strokeWidth={1}
            strokeDasharray="4 4"
            strokeOpacity={0.4}
            fill="transparent"
            dot={false}
            activeDot={false}
          />

          <Area
            type="monotone"
            dataKey="forecast"
            stroke="#6366f1"
            strokeWidth={2.5}
            fill="url(#forecastFill)"
            dot={{ fill: "#6366f1", r: 3, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: "#a5b4fc", strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
