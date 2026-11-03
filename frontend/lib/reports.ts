import type { BriefingSignal } from "@/components/ExecutiveSummary";

export interface RiskCustomer {
  id: string;
  score: number;
  reason?: string;
  inactive_days?: number;
  status?: "new" | "still_at_risk" | "won_back";
}

export interface RiskComparisonTotals {
  newly_at_risk?: number;
  still_at_risk?: number;
  won_back?: number;
}

/**
 * Everything the report endpoint can return that the UI reads.
 * Every field is optional so an older or partial report never crashes a page.
 */
export interface ReportData {
  id?: string;
  session_id?: string;
  currency?: string;
  revenue?: {
    currency?: string;
    product_breakdown?: Array<{
      category?: string;
      product?: string;
      total_revenue?: number;
      orders?: number;
    }>;
  };
  ai_summary?: string;
  forecast?: number[];
  forecast_upper?: number[];
  forecast_lower?: number[];
  forecast_dates?: string[];
  forecast_growth?: number;
  forecast_confidence?: "high" | "medium" | "low";
  monthly_revenue_forecast?: number;
  average_order_value?: number;
  predicted_churn_risk?: number;
  repeat_customer_rate?: number;
  customer_health_score?: number;
  money_leaks?: Array<{ severity: string; title: string; message: string }>;
  customer_segments?: {
    risky?: RiskCustomer[];
    loyal?: Array<{ id: string; total_spend: number; orders: number; vip_score?: number }>;
  };
  feature_importance?: Array<[string, number] | { feature: string; importance: number }>;
  customers?: {
    total_high_risk?: number;
    high_risk_customers?: RiskCustomer[];
  };
  newly_at_risk?: RiskCustomer[];
  still_at_risk?: RiskCustomer[];
  won_back_customers?: RiskCustomer[];
  risk_comparison_totals?: RiskComparisonTotals;
  retention_metrics?: {
    repeat_customer_rate?: number;
    high_risk_customers?: number;
    vip_customers?: number;
    customer_health_score?: number;
  };
  // Model details
  model?: string;
  target?: string;
  problem_type?: string;
  industry?: string;
  confidence?: "high" | "medium" | "low";
  rows?: number;
  insights?: string[];
  recommendations?: string[];
  metrics?: {
    cv_mean?: number;
    test_score?: number;
    overfitting_gap?: number;
    [key: string]: unknown;
  } | null;
}

/** Same formulas the dashboard uses. Values are read, never recalculated differently. */
export function deriveReport(r: ReportData) {
  const healthScore = Number(r.customer_health_score ?? r.retention_metrics?.customer_health_score ?? 0);
  const repeatRate  = Number(r.repeat_customer_rate ?? r.retention_metrics?.repeat_customer_rate ?? 0);
  const churnRisk   = Number(r.predicted_churn_risk ?? 0);
  const riskCount   = Number(
    r.customers?.total_high_risk ??
    r.retention_metrics?.high_risk_customers ??
    r.customer_segments?.risky?.length ??
    0
  );
  const forecastGrowth = Number(r.forecast_growth ?? 0);
  const forecastConf   = r.forecast_confidence ?? "medium";
  const healthStatus   = healthScore >= 75 ? "Healthy" : healthScore >= 50 ? "Moderate Risk" : "Critical";
  const currency       = r.revenue?.currency || r.currency || "$";

  return {
    healthScore, repeatRate, churnRisk, riskCount,
    forecastGrowth, forecastConf, healthStatus, currency,
  };
}

/** The "figures behind it" column of the AI briefing. */
export function briefingSignals(d: ReturnType<typeof deriveReport>): BriefingSignal[] {
  return [
    {
      label: "Customer health",
      value: `${d.healthScore.toFixed(1)}%`,
      hint: d.healthStatus,
      tone: d.healthScore >= 75 ? "good" : d.healthScore >= 50 ? "warn" : "risk",
    },
    {
      label: "High-risk customers",
      value: String(d.riskCount),
      hint: `${d.churnRisk}% predicted churn risk`,
      tone: d.riskCount > 0 ? "warn" : "good",
    },
    {
      label: "Revenue forecast",
      value: d.forecastGrowth > 0 ? `+${d.forecastGrowth}%` : d.forecastGrowth < 0 ? `${d.forecastGrowth}%` : "Stable",
      hint: `${d.forecastConf} confidence`,
      tone: d.forecastGrowth < 0 ? "warn" : d.forecastGrowth > 0 ? "good" : "neutral",
    },
    {
      label: "Repeat rate",
      value: `${d.repeatRate.toFixed(1)}%`,
      hint: "Returning buyers",
      tone: "neutral",
    },
  ];
}