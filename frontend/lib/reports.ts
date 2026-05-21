/**
 * reports.ts — frontend report utility
 *
 * IMPORTANT: saveReport() is intentionally removed.
 * The backend (analyze.py) already saves to Supabase after every analysis.
 * Calling save from the frontend too = duplicate reports in history.
 *
 * loadReports() is kept but now just a thin wrapper —
 * the dashboard fetches reports via the backend API (/analyze/reports)
 * which is the single source of truth.
 *
 * This file is kept for any component that still imports from "@/lib/reports"
 * so it doesn't break builds.
 */

import { supabase } from "@/lib/supabase";

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
export interface ReportRow {
  id: string;
  user_id: string;
  shop: string;
  report_type?: string;
  created_at: string;
  report_data: Record<string, any>;
}

// ─────────────────────────────────────────────
// saveReport — NO-OP
// Backend handles persistence. Do not save from frontend.
// ─────────────────────────────────────────────
export async function saveReport(_report: any): Promise<void> {
  // intentionally empty — backend saves via analyze.py
  return;
}

// ─────────────────────────────────────────────
// loadReports — direct Supabase read (fallback)
// The dashboard uses /analyze/reports API endpoint instead.
// This function exists for any legacy component that imports it.
// ─────────────────────────────────────────────
export async function loadReports(): Promise<any[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("reports")
    .select("id, shop, report_type, created_at, report_data")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    console.error("[reports.ts] loadReports error:", error.message);
    return [];
  }

  // Flatten: spread report_data at top level, keep meta fields
  return (data || []).map(row => ({
    ...row.report_data,
    id:          row.id,
    shop:        row.shop,
    report_type: row.report_type,
    created_at:  row.created_at,
  }));
}