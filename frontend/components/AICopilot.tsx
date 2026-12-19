"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bot, Check, FileText, Loader2, Send, Sparkles, User, Wand2, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import LockedFeature from "@/components/LockedFeature";
import ProvenanceTag from "@/components/ui/ProvenanceTag";
import { subscribeToCopilotAsk } from "@/lib/copilotEvents";
import { supabase } from "@/lib/supabase";

interface AICopilotProps {
  report: CopilotReport;
  reportId?: string;
  plan?: string;
  onQAUpdate?: (qa: QAItem[]) => void;
  onUpgradeClick?: () => void;
  externalPrompt?: { id: number; text: string } | null;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  savedToReport?: boolean;
  questionText?: string;
  turnId?: string;
  /** Only genuine successful backend Copilot replies receive AI provenance. */
  kind?: "ai" | "system";
}

interface QAItem {
  question: string;
  answer: string;
}

interface ProductBreakdownItem {
  category?: string;
  product?: string;
  total_revenue?: number;
  orders?: number;
}

interface SchemaProfileColumn {
  name?: string;
  sample_values?: unknown[];
}

interface CopilotReport {
  monthly_revenue_forecast?: number;
  average_order_value?: number;
  predicted_churn_risk?: number;
  repeat_customer_rate?: number;
  customer_health_score?: number;
  total_revenue?: number;
  total_orders?: number;
  total_customers?: number;
  high_risk_customers?: unknown;
  risk_comparison_totals?: {
    newly_at_risk?: number;
    still_at_risk?: number;
    won_back?: number;
  };
  retention_metrics?: {
    high_risk_customers?: number;
  };
  currency?: string;
  customers?: {
    total_high_risk?: number;
    high_risk_customers?: unknown[];
  };
  revenue?: {
    currency?: string;
    product_breakdown?: ProductBreakdownItem[];
  };
  feature_importance?: unknown[];
  product_breakdown?: ProductBreakdownItem[];
  schema_profile?: SchemaProfileColumn[];
  pricing_impact?: unknown[];
  category_impact?: unknown[];
  overview?: { kpis?: { top_driver?: unknown } };
  customer_segments?: {
    loyal?: unknown[];
    risky?: unknown[];
    [key: string]: unknown;
  };
  money_leaks?: unknown[];
  forecast?: unknown[];
  forecast_growth?: number;
  churn_insights?: unknown[];
  retention_actions?: unknown[];
  industry?: string;
  ai_summary?: string;
  insights?: unknown[];
}

function finiteNumber(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return value;
}

function nonNegativeCount(value: unknown): number | undefined {
  const number = finiteNumber(value);
  return number === undefined ? undefined : Math.max(0, Math.trunc(number));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

// ─────────────────────────────────────────────
// SUGGESTED QUESTIONS
// Data-specific categories appear only when this report contains the relevant
// data. General Growth and Strategy prompts remain available as exploratory questions.
// ─────────────────────────────────────────────
const hasItems = (v: unknown) => Array.isArray(v) && v.length > 0;

interface QuestionSet {
  label: string;
  questions: string[];
  available?: (r: CopilotReport) => boolean;
}

const conversationSets: QuestionSet[] = [
  {
    label: "Product",
    available: (r) =>
      hasItems(r.product_breakdown) || hasItems(r.revenue?.product_breakdown),
    questions: [
      "Which product category drives most revenue?",
      "Why is that category performing better?",
      "How do I boost weaker categories?",
    ],
  },
  {
    label: "Churn",
    available: (r) =>
      hasItems(r.customer_segments?.risky) ||
      hasItems(r.churn_insights) ||
      hasItems(r.high_risk_customers) ||
      Number(r.high_risk_customers) > 0,
    questions: [
      "Which customers are at risk of churning?",
      "What's the best way to reach out to them?",
      "What offer should I give them specifically?",
    ],
  },
  {
    label: "Revenue",
    available: (r) =>
      hasItems(r.forecast) || Number(r.monthly_revenue_forecast) > 0,
    questions: [
      "What is my revenue forecast for next week?",
      "What is my estimated monthly revenue?",
      "Give me 3 actions to improve revenue this week",
    ],
  },
  {
    label: "Growth",
    questions: [
      "What's my biggest growth opportunity right now?",
      "How do I execute on that opportunity?",
      "What's my biggest risk if I don't act?",
    ],
  },
  {
    label: "Customers",
    available: (r) =>
      hasItems(r.customer_segments?.loyal) ||
      hasItems(r.customer_segments?.risky),
    questions: [
      "Which customers are most valuable?",
      "How do I turn one-time buyers into repeat customers?",
      "What would happen if I lost my top 5 customers?",
    ],
  },
  {
    label: "Strategy",
    questions: [
      "What should I fix first in my store?",
      "Where am I losing the most money?",
      "How do I increase average order value?",
    ],
  },
];

// ─────────────────────────────────────────────
// LIGHT MARKDOWN RENDERING FOR AI ANSWERS
// Formatting only: paragraphs, bullets, numbered lists, headings, **bold**.
// Rendered as React nodes (never as HTML). The saved/PDF text is the raw answer.
// ─────────────────────────────────────────────
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*\n]+\*\*)/g).map((part, i) =>
    part.length > 4 && part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-white">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let para: string[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushPara = () => {
    if (!para.length) return;
    blocks.push(
      <p key={`p-${blocks.length}`}>
        {para.map((line, i) => (
          <span key={i}>
            {i > 0 && <br />}
            {renderInline(line)}
          </span>
        ))}
      </p>
    );
    para = [];
  };

  const flushList = () => {
    if (!listItems.length) return;
    const Tag = listOrdered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={`l-${blocks.length}`}
        className={`space-y-1 pl-5 ${listOrdered ? "list-decimal" : "list-disc"} marker:text-slate-500`}
      >
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();

    if (!line) {
      flushPara();
      flushList();
      continue;
    }

    const heading = line.match(/^#{1,4}\s+(.*)$/);
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);

    if (heading) {
      flushPara();
      flushList();
      blocks.push(
        <p key={`h-${blocks.length}`} className="font-semibold text-white">
          {renderInline(heading[1])}
        </p>
      );
    } else if (bullet || numbered) {
      flushPara();
      const ordered = Boolean(numbered);
      if (listItems.length && ordered !== listOrdered) flushList();
      listOrdered = ordered;
      listItems.push((bullet ?? numbered)![1]);
    } else {
      flushList();
      para.push(line);
    }
  }

  flushPara();
  flushList();

  return <div className="space-y-3">{blocks}</div>;
}

// ─────────────────────────────────────────────
// COPILOT UI
// ─────────────────────────────────────────────
function CopilotUI({
  report,
  reportId,
  onQAUpdate,
  onUpgradeClick,
  listenForAsk = false,
  externalPrompt,
}: {
  report: CopilotReport;
  reportId?: string;
  onQAUpdate?: (qa: QAItem[]) => void;
  onUpgradeClick?: () => void;
  listenForAsk?: boolean;
  externalPrompt?: { id: number; text: string } | null;
}) {
  const [message,  setMessage]  = useState("");
  const [loading,  setLoading]  = useState(false);
  const [historyLoading, setHistoryLoading] = useState(Boolean(reportId));
  const [persistenceError, setPersistenceError] = useState("");
  const [savedQA,  setSavedQA]  = useState<QAItem[]>([]);
  const [activeSet, setActiveSet] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([{
    role: "assistant",
    content: "Hi — I'm your AI business copilot. Ask me about churn, revenue trends, customer behavior, forecasts, or growth opportunities.",
    kind: "system",
  }]);

  const bottomRef  = useRef<HTMLDivElement | null>(null);
  const inputRef   = useRef<HTMLInputElement | null>(null);
  const isFirstRef = useRef(true);
  const onQAUpdateRef = useRef(onQAUpdate);
  const API_BASE = (
    process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
  ).replace(/\/$/, "");

  const getAccessToken = async () => {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (error || !session?.access_token) {
      throw new Error("Your session has expired. Please sign in again.");
    }
    return session.access_token;
  };

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    if (!reportId) {
      return () => {
        active = false;
        controller.abort();
      };
    }

    void (async () => {
      try {
        await new Promise<void>((resolve) => {
          window.setTimeout(() => {
            if (active) {
              setHistoryLoading(true);
              setPersistenceError("");
              setMessages([{
                role: "assistant",
                content: "Hi — I'm your AI business copilot. Ask me about churn, revenue trends, customer behavior, forecasts, or growth opportunities.",
                kind: "system",
              }]);
              setSavedQA([]);
            }
            resolve();
          }, 0);
        });
        const token = await getAccessToken();
        const response = await fetch(
          `${API_BASE}/chat/history/${encodeURIComponent(reportId)}`,
          {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (!response.ok) throw new Error("Unable to load Copilot history.");

        const data: unknown = await response.json();
        const rows = typeof data === "object" && data !== null && "messages" in data &&
          Array.isArray((data as { messages?: unknown }).messages)
          ? (data as { messages: unknown[] }).messages
          : [];
        const restored: ChatMessage[] = [];
        const restoredQA: QAItem[] = [];
        let lastQuestion = "";

        for (const row of rows) {
          if (typeof row !== "object" || row === null) continue;
          const item = row as {
            role?: unknown;
            content?: unknown;
            turn_id?: unknown;
            saved_to_pdf?: unknown;
          };
          if (
            (item.role !== "user" && item.role !== "assistant") ||
            typeof item.content !== "string"
          ) continue;

          if (item.role === "user") {
            lastQuestion = item.content;
            restored.push({ role: "user", content: item.content });
          } else {
            const turnId = typeof item.turn_id === "string" ? item.turn_id : undefined;
            const savedToReport = item.saved_to_pdf === true;
            restored.push({
              role: "assistant",
              content: item.content,
              questionText: lastQuestion,
              savedToReport,
              turnId,
              kind: "ai",
            });
            if (savedToReport) {
              restoredQA.push({
                question: lastQuestion || "Business question",
                answer: item.content,
              });
            }
          }
        }

        if (active) {
          setMessages((previous) => [
            previous[0],
            ...restored,
          ]);
          setSavedQA(restoredQA);
        }
      } catch (error) {
        if (active && (error as { name?: string }).name !== "AbortError") {
          console.warn("Copilot history load failed:", error);
          setPersistenceError("Saved Copilot history could not be loaded.");
        }
      } finally {
        if (active) setHistoryLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [API_BASE, reportId]);

  const sets = useMemo(
    () => conversationSets.filter((s) => !s.available || s.available(report)),
    [report]
  );
  const current = sets[Math.min(activeSet, sets.length - 1)];

  useEffect(() => {
    if (isFirstRef.current) { isFirstRef.current = false; return; }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "nearest",
    });
  }, [messages]);

  useEffect(() => {
    onQAUpdateRef.current = onQAUpdate;
  }, [onQAUpdate]);

  useEffect(() => {
    onQAUpdateRef.current?.(savedQA);
  }, [savedQA]);

  // "Ask the Copilot" buttons elsewhere on the page pre-fill the input.
  // Nothing is sent until the person presses Send.
  useEffect(() => {
    if (!listenForAsk) return;
    return subscribeToCopilotAsk(({ question }) => {
      setMessage(question);
      inputRef.current?.focus({ preventScroll: true });
    });
  }, [listenForAsk]);

  const sendMessage = async (prompt?: string) => {
    const finalMessage = prompt || message;
    if (!finalMessage.trim() || loading || historyLoading) return;

    setLoading(true);

    try {
      // The backend /chat endpoint is authenticated.
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        setMessages(prev => [
          ...prev,
          {
            role: "assistant",
            content: "Your session has expired. Please sign in again.",
            questionText: finalMessage,
            kind: "system",
          },
        ]);
        return;
      }

      const updatedMessages: ChatMessage[] = [
        ...messages,
        { role: "user", content: finalMessage },
      ];
      const requestTurnId = reportId ? crypto.randomUUID() : undefined;
      const requestHistory = updatedMessages
        .filter((item) => item.kind !== "system")
        .slice(-12)
        .map((item) => ({ role: item.role, content: item.content }));

      // The dashboard can provide product breakdown and currency either at
      // the report root or nested under revenue. Preserve both response shapes.
      const products =
        report?.product_breakdown || report?.revenue?.product_breakdown || [];
      const currency = report?.revenue?.currency || report?.currency || "$";
      const totalHighRiskCustomers =
        nonNegativeCount(report?.customers?.total_high_risk) ??
        nonNegativeCount(report?.retention_metrics?.high_risk_customers) ??
        nonNegativeCount(report?.high_risk_customers);
      const legacyRiskySample = report?.customer_segments?.risky;
      const highRiskCustomerSample = Array.isArray(
        report?.customers?.high_risk_customers
      )
        ? report.customers.high_risk_customers
        : Array.isArray(report?.high_risk_customers)
          ? report.high_risk_customers
          : Array.isArray(legacyRiskySample)
            ? legacyRiskySample
            : [];
      const comparisonTotals = report?.risk_comparison_totals;

      setMessages(updatedMessages);
      setMessage("");

      const res = await fetch(`${API_BASE}/chat/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          message: finalMessage,
          history: requestHistory,
          ...(reportId ? { report_id: reportId } : {}),
          ...(requestTurnId ? { turn_id: requestTurnId } : {}),
          context: {
            metrics: {
              monthly_revenue_forecast: report?.monthly_revenue_forecast,
              average_order_value:      report?.average_order_value,
              predicted_churn_risk:     report?.predicted_churn_risk,
              repeat_customer_rate:     report?.repeat_customer_rate,
              customer_health_score:    report?.customer_health_score,
              total_revenue:            report?.total_revenue,
              total_orders:             report?.total_orders,
              total_customers:          report?.total_customers,
              total_high_risk_customers: totalHighRiskCustomers,
              newly_at_risk_count:      nonNegativeCount(comparisonTotals?.newly_at_risk),
              still_at_risk_count:      nonNegativeCount(comparisonTotals?.still_at_risk),
              won_back_count:            nonNegativeCount(comparisonTotals?.won_back),
              high_risk_customer_sample: highRiskCustomerSample,
              high_risk_customer_sample_size: highRiskCustomerSample.length,
              // Legacy name retained for older backend/context consumers.
              high_risk_customers:      totalHighRiskCustomers,
              currency,
              growth_drivers:           report?.feature_importance || [],
              product_breakdown:        products,
              top_category:             products[0]?.category || products[0]?.product || "",
              category_revenue:         products.map((p: ProductBreakdownItem) =>
                `${p.category || p.product || "Unknown"}: ${currency}${(p.total_revenue ?? 0).toLocaleString()} (${p.orders ?? 0} orders)`
              ),
              top_products:      products.slice(0, 5),
              product_revenue:   products.map((p: ProductBreakdownItem) =>
                `${p.category || p.product || "Unknown"}: ${currency}${(p.total_revenue ?? 0).toLocaleString()}`
              ),
              all_products:      (report?.schema_profile || [])
                .filter((col: SchemaProfileColumn) => col.name === 'product')
                .map((col: SchemaProfileColumn) => col.sample_values || [])
                .flat()
                .slice(0, 10),
              // ← END
              pricing_impact:    report?.pricing_impact || [],
              category_impact:   report?.category_impact || [],
              top_driver:        report?.overview?.kpis?.top_driver,
              vip_customers:     report?.customer_segments?.loyal || [],
              at_risk_customers: report?.customer_segments?.risky || [],
              customer_segments: report?.customer_segments || {},
              money_leaks:       report?.money_leaks || [],
              predictions:       report?.forecast || [],
              revenue_trend:     report?.forecast_growth || 0,
              churn_insights:    report?.churn_insights || [],
              retention_actions: report?.retention_actions || [],
              industry:          report?.industry || "",
              ai_summary:        report?.ai_summary || "",
              insights:          report?.insights || [],
            },
            insights:       report?.ai_summary || "",
            schema_profile: report?.schema_profile || [],
          },
        }),
      });

      if (res.status === 401) {
        setMessages(prev => [
          ...prev,
          {
            role: "assistant",
            content: "Your session has expired. Please sign in again.",
            questionText: finalMessage,
            kind: "system",
          },
        ]);
        return;
      }

      if (res.status === 403) {
        const errorData = await res.json().catch(() => ({}));
        const detail = errorData?.detail;
        const message =
          typeof detail === "string"
            ? detail
            : typeof detail?.message === "string"
              ? detail.message
              : "AI Business Copilot is locked for your current plan or trial status.";

        setMessages(prev => [
          ...prev,
          {
            role: "assistant",
            content: message,
            questionText: finalMessage,
            kind: "system",
          },
        ]);

        onUpgradeClick?.();
        return;
      }

      if (!res.ok) {
        throw new Error("Chat request failed");
      }

      const data: unknown = await res.json();
      const response =
        typeof data === "object" && data !== null && "response" in data &&
        typeof (data as { response?: unknown }).response === "string"
          ? (data as { response: string }).response.trim()
          : "";
      const turnId =
        typeof data === "object" && data !== null && "turn_id" in data &&
        typeof (data as { turn_id?: unknown }).turn_id === "string"
          ? (data as { turn_id: string }).turn_id
          : undefined;
      const responseReportId =
        typeof data === "object" && data !== null && "report_id" in data &&
        typeof (data as { report_id?: unknown }).report_id === "string"
          ? (data as { report_id: string }).report_id
          : undefined;

      if (reportId && (!isUuid(turnId) || responseReportId !== reportId)) {
        setMessages(prev => [...prev, {
          role: "assistant",
          content: "The Copilot answer was generated but could not be saved to this report. Please try again; if it continues, contact support.",
          questionText: finalMessage,
          kind: "system",
        }]);
        setPersistenceError(
          "The server did not confirm persistence for this answer. No PDF selection was changed."
        );
        return;
      }

      setMessages(prev => [...prev, {
        role: "assistant",
        content: response || "No response generated.",
        savedToReport: false,
        questionText: finalMessage,
        turnId,
        kind: response ? "ai" : "system",
      }]);
      setPersistenceError("");
    } catch {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "Something went wrong while generating insights.",
        questionText: finalMessage,
        kind: "system",
      }]);
    } finally {
      setLoading(false);
    }
  };

  const updatePdfSelection = async (turnId: string, savedToPdf: boolean) => {
    const token = await getAccessToken();
    const response = await fetch(
      `${API_BASE}/chat/messages/${encodeURIComponent(turnId)}/pdf`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ saved_to_pdf: savedToPdf }),
      }
    );
    if (!response.ok) throw new Error("Unable to save PDF selection.");
  };

  const saveToReport = async (index: number) => {
    const msg = messages[index];
    if (!msg || msg.role !== "assistant" || msg.kind !== "ai" || msg.savedToReport) return;
    if (!msg.turnId) {
      setPersistenceError(
        "This answer has no saved conversation turn. Reload the report and try again; if it persists, contact support."
      );
      return;
    }
    try {
      await updatePdfSelection(msg.turnId, true);
    } catch (error) {
      console.warn("Failed to save Copilot answer to PDF:", error);
      setPersistenceError("Could not save this answer to the PDF.");
      return;
    }
    setSavedQA(prev => [...prev, { question: msg.questionText || "Business question", answer: msg.content }]);
    setMessages(prev => prev.map((m, i) => i === index ? { ...m, savedToReport: true } : m));
    setPersistenceError("");
  };

  const removeFromReport = async (index: number) => {
    const msg = messages[index];
    if (!msg) return;
    if (!msg.turnId) return;
    try {
      await updatePdfSelection(msg.turnId, false);
    } catch (error) {
      console.warn("Failed to remove Copilot answer from PDF:", error);
      setPersistenceError("Could not remove this answer from the PDF.");
      return;
    }
    setSavedQA(prev => {
      const matchIndex = prev.findIndex(
        qa =>
          qa.answer === msg.content &&
          qa.question === (msg.questionText || "Business question")
      );

      if (matchIndex === -1) return prev;
      return [...prev.slice(0, matchIndex), ...prev.slice(matchIndex + 1)];
    });
    setMessages(prev => prev.map((m, i) => i === index ? { ...m, savedToReport: false } : m));
    setPersistenceError("");
  };


  useEffect(() => {
    if (externalPrompt?.text) {
      void sendMessage(externalPrompt.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt?.id]);

  return (
    <section
      aria-label="AI Business Copilot"
      className="ai-panel rounded-[22px] overflow-hidden"
    >
      {/* HEADER */}
      <div className="p-5 sm:p-6 border-b border-white/[0.07] flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-violet-500/15 flex items-center justify-center shrink-0">
            <Sparkles size={20} className="text-violet-300" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-white">AI Business Copilot</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Ask about the report you have open. Answers are written by AI from its data.
            </p>
          </div>
        </div>
        {savedQA.length > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-semibold">
            <FileText size={12} aria-hidden="true" />
            {savedQA.length} answer{savedQA.length > 1 ? "s" : ""} saved to PDF
          </div>
        )}
      </div>

      {/* SUGGESTED QUESTIONS */}
      {current && (
        <div className="px-5 sm:px-6 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Question topics">
            {sets.map((set, i) => {
              const isActive = set === current;
              return (
                <button
                  key={set.label}
                  type="button"
                  onClick={() => setActiveSet(i)}
                  aria-pressed={isActive}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? "border-violet-400/40 bg-violet-500/20 text-white"
                      : "border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-white hover:border-white/[0.16]"
                  }`}
                >
                  {set.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {current.questions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendMessage(q)}
                disabled={loading || historyLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:border-violet-400/30 hover:bg-violet-500/10 hover:text-white disabled:opacity-50"
              >
                <Wand2 size={11} className="shrink-0 text-violet-300" aria-hidden="true" />
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CHAT */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        className="h-[min(62vh,520px)] min-h-[300px] overflow-y-auto p-5 sm:p-6 space-y-4"
      >
        {historyLoading && (
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <Loader2 size={15} className="animate-spin text-violet-300" aria-hidden="true" />
            Loading saved conversation…
          </div>
        )}
        <AnimatePresence initial={false}>
          {messages.map((msg, index) => (
            <motion.div key={index} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              {msg.role === "assistant" && (
                <div className="w-9 h-9 rounded-xl bg-violet-500/10 border border-violet-400/20 flex items-center justify-center shrink-0 mt-1">
                  <Bot size={16} className="text-violet-300" aria-hidden="true" />
                </div>
              )}
              <div className="flex flex-col gap-2 max-w-[88%] min-w-0">
                {msg.role === "assistant" && msg.kind === "ai" && (
                  <div><ProvenanceTag kind="ai" /></div>
                )}
                <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed break-words ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white whitespace-pre-wrap"
                    : "bg-white/[0.04] border border-white/[0.07] text-slate-200"
                }`}>
                  {msg.role === "assistant" ? <RichText text={msg.content} /> : msg.content}
                </div>
                {msg.role === "assistant" && msg.kind === "ai" && index > 0 && (
                  <div className="flex items-center gap-2">
                    {!msg.savedToReport ? (
                      <button type="button" onClick={() => saveToReport(index)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.07] hover:bg-violet-500/10 hover:border-violet-400/25 text-slate-400 hover:text-violet-200 transition-colors text-[11px] font-semibold">
                        <FileText size={11} aria-hidden="true" /> Add to PDF report
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[11px] font-semibold">
                          <Check size={11} aria-hidden="true" /> Added to PDF
                        </div>
                        <button type="button" onClick={() => removeFromReport(index)}
                          className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.06] hover:border-red-500/25 hover:text-red-300 text-slate-500 text-[11px] transition-colors">
                          <X size={11} aria-hidden="true" /> Remove
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {msg.role === "user" && (
                <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center shrink-0 mt-1">
                  <User size={16} className="text-slate-300" aria-hidden="true" />
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {loading && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-500/10 border border-violet-400/20 flex items-center justify-center">
              <Loader2 size={16} className="text-violet-300 animate-spin" aria-hidden="true" />
            </div>
            <div className="rounded-2xl px-4 py-3 bg-white/[0.04] border border-white/[0.07] text-slate-400 text-sm">
              Generating a response…
            </div>
          </motion.div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* INPUT */}
      <div className="p-4 border-t border-white/[0.07]">
        {persistenceError && (
          <div role="status" className="mb-3 rounded-xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            {persistenceError}
          </div>
        )}
        {savedQA.length > 0 && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-violet-500/5 border border-violet-400/10 text-[11px] text-slate-400">
            <span className="text-violet-300 font-semibold">{savedQA.length} answer{savedQA.length > 1 ? "s" : ""}</span> will be included in your PDF download
          </div>
        )}
        <div className="flex items-center gap-3 bg-white/[0.04] border border-white/[0.08] rounded-2xl p-2 focus-within:border-violet-400/40">
          <input
            ref={inputRef}
            value={message}
            onChange={e => setMessage(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !loading && !historyLoading) sendMessage(); }}
            aria-label="Ask the Copilot a question"
            placeholder="Ask about churn, revenue, retention, or growth..."
            className="flex-1 min-w-0 bg-transparent outline-none text-sm text-white placeholder:text-slate-500 px-3"
          />
          <button type="button" onClick={() => sendMessage()} disabled={loading || historyLoading || !message.trim()}
            aria-label="Send question"
            className="w-11 h-11 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 flex items-center justify-center transition-colors">
            <Send size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

export default function AICopilot({ report, reportId, plan = "free", onQAUpdate, onUpgradeClick, externalPrompt }: AICopilotProps) {
  const isLocked = plan === "free";

  if (isLocked) {
    return (
      <LockedFeature
        title="AI Business Copilot"
        description="Ask anything about churn, revenue, customers, and growth. Get instant AI-powered answers grounded in your real store data."
        requiredPlan="starter"
        onUpgrade={() => onUpgradeClick?.()}
      >
        <CopilotUI report={report} reportId={reportId} />
      </LockedFeature>
    );
  }

  return (
    <CopilotUI
      report={report}
      reportId={reportId}
      externalPrompt={externalPrompt}
      onQAUpdate={onQAUpdate}
      onUpgradeClick={onUpgradeClick}
      listenForAsk
    />
  );
}