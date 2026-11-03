"use client";

import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LineChart as LineChartIcon } from "lucide-react";
import { useReducedMotion } from "framer-motion";

interface AnalysisResult {
  forecast?: number[];
  forecast_dates?: string[];
  forecast_upper?: number[];
  forecast_lower?: number[];
  metrics?: Record<string, unknown> | null;
}

interface ForecastPoint {
  day: string;
  forecast: number;
  upper?: number;
  lower?: number;
  confidenceRange?: [number, number] | null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

// Currency is intentionally treated as a display prefix because the dashboard
// currently passes the report's existing currency symbol (for example, "$" or "₹").
function fmtCurrency(value: number, symbol = ""): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  const compact = new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  return `${symbol}${compact.format(safeValue)}`;
}

function fmtExact(value: number, symbol = ""): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  return `${symbol}${new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 0,
  }).format(safeValue)}`;
}

function fmtDate(value: string): string {
  if (typeof value !== "string" || !value.trim()) return "Unknown date";

  try {
    // Date-only strings are anchored to local midnight to avoid showing the
    // previous calendar day in timezones west of UTC.
    const input = /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T00:00:00`
      : value;
    const date = new Date(input);
    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
    });
  } catch {
    return value;
  }
}

interface TooltipPayloadItem {
  dataKey?: unknown;
  value?: number | string | null | readonly (number | string)[];
}

function CustomTooltip({
  active,
  payload,
  label,
  currency = "",
}: {
  active?: boolean;
  payload?: readonly TooltipPayloadItem[];
  label?: string | number;
  currency?: string;
}) {
  if (!active || !payload?.length) return null;

  const forecast = payload.find((item) => item.dataKey === "forecast");
  const upper = payload.find((item) => item.dataKey === "upper");
  const lower = payload.find((item) => item.dataKey === "lower");

  return (
    <div className="bg-[#0E1424] border border-white/10 rounded-xl p-4 shadow-2xl min-w-[170px]">
      <p className="text-xs text-slate-400 font-semibold mb-2">{label}</p>

      {forecast && forecast.value != null && isFiniteNumber(Number(forecast.value)) && (
        <div className="flex items-center justify-between gap-4 mb-1">
          <span className="text-xs text-cyan-300 font-semibold">Forecast</span>
          <span className="text-sm font-extrabold text-white tabular-nums">
            {fmtExact(Number(forecast.value), currency)}
          </span>
        </div>
      )}

      {upper && lower &&
        upper.value != null &&
        lower.value != null &&
        isFiniteNumber(Number(upper.value)) &&
        isFiniteNumber(Number(lower.value)) && (
          <div className="flex items-center justify-between gap-4 mt-1.5 pt-1.5 border-t border-white/[0.06]">
            <span className="text-[11px] text-slate-500">Confidence range</span>
            <span className="text-[11px] text-slate-300 tabular-nums">
              {fmtExact(Number(lower.value), currency)} to {fmtExact(Number(upper.value), currency)}
            </span>
          </div>
        )}
    </div>
  );
}

export default function ForecastChart({
  result,
  currency = "",
}: {
  result: AnalysisResult;
  currency?: string;
}) {
  const reduceMotion = useReducedMotion();
  const generatedId = useId();
  const chartId = generatedId.replace(/[^a-zA-Z0-9_-]/g, "");
  const forecastGradientId = `forecastFill-${chartId}`;
  const bandGradientId = `bandFill-${chartId}`;
  const safeCurrency = typeof currency === "string" ? currency.trim() : "";

  const metricForecast = result.metrics?.forecast;
  const primaryForecast = Array.isArray(result.forecast) ? result.forecast : [];
  const fallbackForecast = Array.isArray(metricForecast) ? metricForecast : [];
  const rawForecast = primaryForecast.some(isFiniteNumber)
    ? primaryForecast
    : fallbackForecast;

  const data: ForecastPoint[] = rawForecast.reduce<ForecastPoint[]>(
    (points, value, index) => {
      if (!isFiniteNumber(value)) return points;

      const forecast = Math.max(0, value);
      const dateValue = result.forecast_dates?.[index];
      const point: ForecastPoint = {
        day:
          typeof dateValue === "string" && dateValue.trim()
            ? fmtDate(dateValue)
            : `Day ${index + 1}`,
        forecast,
      };

      const upperValue = result.forecast_upper?.[index];
      const lowerValue = result.forecast_lower?.[index];

      // Keep the confidence interval only when both bounds are finite. Sort
      // malformed reversed bounds, but never manufacture missing values.
      if (isFiniteNumber(upperValue) && isFiniteNumber(lowerValue)) {
        const upper = Math.max(0, Math.max(upperValue, lowerValue));
        const lower = Math.max(0, Math.min(upperValue, lowerValue));
        point.upper = upper;
        point.lower = lower;
        point.confidenceRange = [lower, upper];
      } else {
        point.confidenceRange = null;
      }

      points.push(point);
      return points;
    },
    []
  );

  if (data.length === 0) {
    return (
      <div className="h-[260px] flex flex-col items-center justify-center gap-3 border border-dashed border-white/[0.08] rounded-xl px-4 text-center">
        <div className="w-10 h-10 rounded-xl bg-white/[0.04] flex items-center justify-center">
          <LineChartIcon size={18} className="text-slate-400" aria-hidden="true" />
        </div>
        <p className="text-slate-300 text-sm font-medium">No forecast data available</p>
        <p className="text-slate-500 text-xs max-w-xs">
          Run an analysis with date and revenue columns to generate forecasts.
        </p>
      </div>
    );
  }

  const hasBand = data.some(
    (point) => Array.isArray(point.confidenceRange)
  );

  const allValues = data.flatMap((point) => [
    point.forecast,
    ...(isFiniteNumber(point.lower) ? [point.lower] : []),
    ...(isFiniteNumber(point.upper) ? [point.upper] : []),
  ]);
  const minValue = allValues.reduce((minimum, value) => Math.min(minimum, value), Infinity);
  const maxValue = allValues.reduce((maximum, value) => Math.max(maximum, value), -Infinity);
  const minVal = Math.max(0, minValue * 0.85);
  const maxVal = Math.max(1, maxValue * 1.15, minVal + 1);
  const avg = Math.round(
    data.reduce((sum, point) => sum + point.forecast, 0) / data.length
  );

  const minimumForecast = data.reduce(
    (minimum, point) => Math.min(minimum, point.forecast),
    Infinity
  );
  const maximumForecast = data.reduce(
    (maximum, point) => Math.max(maximum, point.forecast),
    -Infinity
  );
  const summary = `Forecast for ${data.length} ${data.length === 1 ? "day" : "days"}, from ${fmtExact(
    minimumForecast,
    safeCurrency
  )} to ${fmtExact(maximumForecast, safeCurrency)}, averaging ${fmtExact(avg, safeCurrency)}.`;

  return (
    <div>
      <div role="img" aria-label={summary} className="h-[280px] sm:h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 5 }}>
            <defs>
              <linearGradient id={forecastGradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
              </linearGradient>
              <linearGradient id={bandGradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity={0.12} />
                <stop offset="100%" stopColor="#22D3EE" stopOpacity={0.025} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="3 3"
              stroke="rgba(255,255,255,0.05)"
              vertical={false}
            />

            <XAxis
              dataKey="day"
              stroke="#334155"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              dy={8}
            />

            <YAxis
              stroke="#334155"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              tickFormatter={(value) => fmtCurrency(Number(value), safeCurrency)}
              domain={[minVal, maxVal]}
              width={56}
            />

            <Tooltip
              cursor={{ stroke: "rgba(255,255,255,0.12)" }}
              content={<CustomTooltip currency={safeCurrency} />}
            />

            <ReferenceLine
              y={avg}
              stroke="#fbbf24"
              strokeDasharray="4 4"
              strokeWidth={1.5}
              strokeOpacity={0.6}
              label={{
                value: "Average",
                position: "insideTopRight",
                fill: "#fbbf24",
                fontSize: 11,
              }}
            />

            {hasBand && (
              <Area
                type="monotone"
                dataKey="confidenceRange"
                stroke="none"
                fill={`url(#${bandGradientId})`}
                dot={false}
                activeDot={false}
                connectNulls={false}
                isAnimationActive={!reduceMotion}
              />
            )}

            {hasBand && (
              <>
                <Line
                  type="monotone"
                  dataKey="upper"
                  stroke="#22D3EE"
                  strokeWidth={1}
                  strokeDasharray="4 4"
                  strokeOpacity={0.45}
                  dot={false}
                  activeDot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="lower"
                  stroke="#22D3EE"
                  strokeWidth={1}
                  strokeDasharray="4 4"
                  strokeOpacity={0.45}
                  dot={false}
                  activeDot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </>
            )}

            <Area
              type="monotone"
              dataKey="forecast"
              stroke="#22D3EE"
              strokeWidth={2.5}
              fill={`url(#${forecastGradientId})`}
              dot={{ fill: "#22D3EE", r: 3, strokeWidth: 0 }}
              activeDot={{ r: 5, fill: "#a5f3fc", strokeWidth: 0 }}
              isAnimationActive={!reduceMotion}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Equivalent tabular data remains available to screen-reader users. */}
      <table className="sr-only">
        <caption>Revenue forecast by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Forecast</th>
            {hasBand && <th scope="col">Lower</th>}
            {hasBand && <th scope="col">Upper</th>}
          </tr>
        </thead>
        <tbody>
          {data.map((point, index) => (
            <tr key={`${point.day}-${index}`}>
              <th scope="row">{point.day}</th>
              <td>{fmtExact(point.forecast, safeCurrency)}</td>
              {hasBand && (
                <td>
                  {isFiniteNumber(point.lower)
                    ? fmtExact(point.lower, safeCurrency)
                    : "Not available"}
                </td>
              )}
              {hasBand && (
                <td>
                  {isFiniteNumber(point.upper)
                    ? fmtExact(point.upper, safeCurrency)
                    : "Not available"}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
