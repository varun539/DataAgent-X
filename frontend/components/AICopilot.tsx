
"use client";
import { useEffect, useRef, useState } from "react";
import { Bot, Loader2, Send, Sparkles, User, Wand2, FileText, Check, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import LockedFeature from "@/components/LockedFeature";
import { supabase } from "@/lib/supabase";

interface AICopilotProps {
  report: CopilotReport;
  plan?: string;
  onQAUpdate?: (qa: QAItem[]) => void;
  onUpgradeClick?: () => void;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  savedToReport?: boolean;
  questionText?: string;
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

const conversationSets = [
  {
    label: "🛍️ Product",
    questions: [
      "Which product category drives most revenue?",
      "Why is that category performing better?",
      "How do I boost weaker categories?",
    ],
  },
  {
    label: "🚨 Churn",
    questions: [
      "Which customers are at risk of churning?",
      "What's the best way to reach out to them?",
      "What offer should I give them specifically?",
    ],
  },

{
    label: "💰 Revenue",
    questions: [
      "What is my revenue forecast for next week?",
      "What is my estimated monthly revenue?",
      "Give me 3 actions to improve revenue this week",
    ],
  },
  {
    label: "📈 Growth",
    questions: [
      "What's my biggest growth opportunity right now?",
      "How do I execute on that opportunity?",
      "What's my biggest risk if I don't act?",
    ],
  },
  {
    label: "👥 Customers",
    questions: [
      "Which customers are most valuable?",
      "How do I turn one-time buyers into repeat customers?",
      "What would happen if I lost my top 5 customers?",
    ],
  },
  {
    label: "🎯 Strategy",
    questions: [
      "What should I fix first in my store?",
      "Where am I losing the most money?",
      "How do I increase average order value?",
    ],
  },
];

function CopilotUI({
  report,
  onQAUpdate,
  onUpgradeClick,
}: {
  report: CopilotReport;
  onQAUpdate?: (qa: QAItem[]) => void;
  onUpgradeClick?: () => void;
}) {
  const [message,  setMessage]  = useState("");
  const [loading,  setLoading]  = useState(false);
  const [savedQA,  setSavedQA]  = useState<QAItem[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([{
    role: "assistant",
    content: "Hi — I'm your AI business copilot. Ask me about churn, revenue trends, customer behavior, forecasts, or growth opportunities.",
  }]);

  const bottomRef  = useRef<HTMLDivElement | null>(null);
  const isFirstRef = useRef(true);
  const onQAUpdateRef = useRef(onQAUpdate);
  const API_BASE = (
    process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
  ).replace(/\/$/, "");

  useEffect(() => {
    if (isFirstRef.current) { isFirstRef.current = false; return; }
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    onQAUpdateRef.current = onQAUpdate;
  }, [onQAUpdate]);

  useEffect(() => {
    onQAUpdateRef.current?.(savedQA);
  }, [savedQA]);

  const sendMessage = async (prompt?: string) => {
    const finalMessage = prompt || message;
    if (!finalMessage.trim() || loading) return;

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
          },
        ]);
        return;
      }

      const updatedMessages: ChatMessage[] = [
        ...messages,
        { role: "user", content: finalMessage },
      ];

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
          history: updatedMessages.map(m => ({ role: m.role, content: m.content })),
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
              high_risk_customers:      report?.high_risk_customers,
              currency:                 report?.revenue?.currency || "$",
              growth_drivers:           report?.feature_importance || [],
              product_breakdown:        report?.product_breakdown || report?.revenue?.product_breakdown || [],
              top_category:             report?.product_breakdown?.[0]?.category || "",
              category_revenue:         (report?.product_breakdown || []).map((p: ProductBreakdownItem) =>
                `${p.category}: $${p.total_revenue?.toLocaleString()} (${p.orders} orders)`
              ),
              top_products:      (report?.product_breakdown || []).slice(0, 5),
              product_revenue:   (report?.product_breakdown || []).map((p: ProductBreakdownItem) =>
                `${p.category || p.product}: $${p.total_revenue?.toLocaleString() || 0}`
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
          },
        ]);
        return;
      }

      if (res.status === 403) {
        const errorData = await res.json().catch(() => ({}));
        const message =
          errorData?.detail ||
          "AI Business Copilot is locked for your current plan or trial status.";

        setMessages(prev => [
          ...prev,
          {
            role: "assistant",
            content: message,
            questionText: finalMessage,
          },
        ]);

        onUpgradeClick?.();
        return;
      }

      if (!res.ok) {
        throw new Error("Chat request failed");
      }

      const data = await res.json();

      setMessages(prev => [...prev, {
        role: "assistant",
        content: data.response || "No response generated.",
        savedToReport: false,
        questionText: finalMessage,
      }]);
    } catch {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "Something went wrong while generating insights.",
        questionText: finalMessage,
      }]);
    } finally {
      setLoading(false);
    }
  };

  const saveToReport = (index: number) => {
    const msg = messages[index];
    if (!msg || msg.role !== "assistant" || msg.savedToReport) return;
    setSavedQA(prev => [...prev, { question: msg.questionText || "Business question", answer: msg.content }]);
    setMessages(prev => prev.map((m, i) => i === index ? { ...m, savedToReport: true } : m));
  };

  const removeFromReport = (index: number) => {
    const msg = messages[index];
    if (!msg) return;
    setSavedQA(prev => prev.filter(qa => qa.answer !== msg.content));
    setMessages(prev => prev.map((m, i) => i === index ? { ...m, savedToReport: false } : m));
  };

  return (
    <div className="rounded-3xl border border-white/[0.06] bg-white/[0.03] overflow-hidden backdrop-blur-xl">
      {/* HEADER */}
      <div className="p-6 border-b border-white/[0.06] flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 flex items-center justify-center">
            <Sparkles size={22} className="text-indigo-400" />
          </div>
          <div>
            <h3 className="text-lg font-black text-white">AI Business Copilot</h3>
            <p className="text-xs text-slate-500 mt-1">Grounded in your real business data</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {savedQA.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold">
              <FileText size={12} />
              {savedQA.length} insight{savedQA.length > 1 ? "s" : ""} saved to PDF
            </div>
          )}
          <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            LIVE CONTEXT
          </div>
        </div>
      </div>

      {/* QUESTION SETS */}
      <div className="p-4 border-b border-white/[0.06] max-h-52 overflow-y-auto">
        <div className="flex flex-col gap-2">
          {conversationSets.map((set, si) => (
            <div key={si} className="flex items-start gap-2">
              <span className="text-[10px] font-bold text-slate-500 pt-2 w-20 shrink-0">{set.label}</span>
              <div className="flex flex-wrap gap-1.5">
                {set.questions.map((q, qi) => (
                  <button
                    key={qi}
                    onClick={() => sendMessage(q)}
                    className="px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:bg-indigo-500/10 hover:border-indigo-500/20 transition-all text-[11px] text-slate-300 hover:text-white flex items-center gap-1.5"
                  >
                    <Wand2 size={9} /> {q}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* CHAT */}
      <div className="h-[420px] overflow-y-auto p-6 space-y-4">
        <AnimatePresence>
          {messages.map((msg, index) => (
            <motion.div key={index} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              {msg.role === "assistant" && (
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0 mt-1">
                  <Bot size={18} className="text-indigo-400" />
                </div>
              )}
              <div className="flex flex-col gap-2 max-w-[85%]">
                <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white"
                    : "bg-white/[0.03] border border-white/[0.06] text-slate-200"
                }`}>
                  {msg.content}
                </div>
                {msg.role === "assistant" && index > 0 && (
                  <div className="flex items-center gap-2">
                    {!msg.savedToReport ? (
                      <button onClick={() => saveToReport(index)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:bg-indigo-500/10 hover:border-indigo-500/20 text-slate-500 hover:text-indigo-400 transition-all text-[10px] font-bold">
                        <FileText size={10} /> Add to PDF Report
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                          <Check size={10} /> Added to PDF
                        </div>
                        <button onClick={() => removeFromReport(index)}
                          className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.05] hover:border-red-500/20 hover:text-red-400 text-slate-600 text-[10px] transition-all">
                          <X size={10} /> Remove
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {msg.role === "user" && (
                <div className="w-10 h-10 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center shrink-0 mt-1">
                  <User size={18} className="text-slate-300" />
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {loading && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
              <Loader2 size={18} className="text-indigo-400 animate-spin" />
            </div>
            <div className="rounded-2xl px-4 py-3 bg-white/[0.03] border border-white/[0.06] text-slate-400 text-sm">
              Thinking deeply about your business...
            </div>
          </motion.div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* INPUT */}
      <div className="p-4 border-t border-white/[0.06]">
        {savedQA.length > 0 && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-indigo-500/5 border border-indigo-500/10 text-[11px] text-slate-500">
            💡 <span className="text-indigo-400 font-bold">{savedQA.length} insight{savedQA.length > 1 ? "s" : ""}</span> will be included in your PDF download
          </div>
        )}
        <div className="flex items-center gap-3 bg-white/[0.03] border border-white/[0.06] rounded-2xl p-2">
          <input
            value={message}
            onChange={e => setMessage(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !loading) sendMessage(); }}
            placeholder="Ask about churn, revenue, retention, or growth..."
            className="flex-1 bg-transparent outline-none text-sm text-white placeholder:text-slate-600 px-3"
          />
          <button onClick={() => sendMessage()} disabled={loading}
            className="w-12 h-12 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 flex items-center justify-center transition-all">
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AICopilot({ report, plan = "free", onQAUpdate, onUpgradeClick }: AICopilotProps) {
  const isLocked = plan === "free";

  if (isLocked) {
    return (
      <LockedFeature
        title="AI Business Copilot"
        description="Ask anything about churn, revenue, customers, and growth. Get instant AI-powered answers grounded in your real store data."
        requiredPlan="starter"
        onUpgrade={() => onUpgradeClick?.()}
      >
        <CopilotUI report={report} />
      </LockedFeature>
    );
  }

  return (
    <CopilotUI
      report={report}
      onQAUpdate={onQAUpdate}
      onUpgradeClick={onUpgradeClick}
    />
  );
}
