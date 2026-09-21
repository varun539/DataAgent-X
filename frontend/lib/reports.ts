/**
 * reports.ts — frontend report utility
 *
 * IMPORTANT:
 * - saveReport() is intentionally removed.
 * - The backend saves reports after every analysis.
 * - loadReports() MUST go through the backend API so authentication,
 *   ownership and product/trial access are enforced centrally.
 *
 * Do NOT query the Supabase `reports` table directly from the frontend.
 */

import { supabase } from "@/lib/supabase";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
).replace(/\/$/, "");

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
export interface ReportRow {
  id: string;
  user_id?: string;
  shop: string;
  report_type?: string;
  created_at: string;
  report_data: Record<string, any>;
}

// ─────────────────────────────────────────────
// saveReport — NO-OP
// Backend handles persistence.
// ─────────────────────────────────────────────
export async function saveReport(_report: any): Promise<void> {
  return;
}

// ─────────────────────────────────────────────
// loadReports — BACKEND ONLY
//
// The backend /analyze/reports endpoint is the single
// source of truth for report history.
//
// This function intentionally returns [] when access is
// denied so legacy callers cannot accidentally surface
// reports from a direct Supabase query.
// ─────────────────────────────────────────────
export async function loadReports(): Promise<any[]> {
  try {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) {
      console.error(
        "[reports.ts] auth session error:",
        sessionError.message
      );
      return [];
    }

    if (!session?.access_token) {
      return [];
    }

    const response = await fetch(`${API_URL}/analyze/reports?limit=20`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      cache: "no-store",
    });

    if (response.status === 401) {
      console.warn("[reports.ts] Session expired.");
      return [];
    }

    if (response.status === 403) {
      // Trial expired / product locked / access denied.
      // Do not surface any cached or previously loaded rows.
      return [];
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(
        "[reports.ts] loadReports failed:",
        response.status,
        detail
      );
      return [];
    }

    const payload = await response.json();

    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.reports)
        ? payload.reports
        : [];

    return rows.map((row: any) => {
      const reportData =
        row?.report_data &&
        typeof row.report_data === "object"
          ? row.report_data
          : {};

      return {
        ...reportData,
        id: row?.id,
        user_id: row?.user_id,
        shop: row?.shop,
        report_type: row?.report_type,
        created_at: row?.created_at,
      };
    });
  } catch (error) {
    console.error("[reports.ts] loadReports error:", error);
    return [];
  }
}
