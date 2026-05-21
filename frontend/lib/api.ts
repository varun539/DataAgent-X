// frontend/lib/api.ts
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function fetchReports(userId: string, limit = 20) {
  const res = await fetch(${API_URL}/analyze/reports?user_id=&limit=);
  if (!res.ok) throw new Error("Failed to load reports");
  return res.json();
}

export async function fetchReport(reportId: string) {
  const res = await fetch(${API_URL}/analyze/report/);
  if (!res.ok) throw new Error("Failed to load report");
  return res.json();
}

export async function triggerSync(shop: string) {
  const res = await fetch(${API_URL}/shopify/sync?shop=, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Sync failed");
  return res.json();
}

export async function pollSyncStatus(jobId: string) {
  const res = await fetch(${API_URL}/shopify/sync-status?job_id=);
  if (!res.ok) throw new Error("Poll failed");
  return res.json();
}
