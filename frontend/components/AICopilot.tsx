"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Loader2, Send, Sparkles, User, Wand2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface AICopilotProps { report: any; }
interface ChatMessage { role: "user" | "assistant"; content: string; }

export default function AICopilot({ report }: AICopilotProps) {
  const [message,  setMessage]  = useState("");
  const [loading,  setLoading]  = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([{
    role: "assistant",
    content: "Hi — I'm your AI business copilot. Ask me about churn, revenue trends, customer behavior, forecasts, or growth opportunities.",
  }]);

  const bottomRef  = useRef<HTMLDivElement | null>(null);
  const isFirstRef = useRef(true); // FIX: track first render

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

  const prompts = [
    "Why is churn increasing?",
    "What revenue risks matter most?",
    "How can I improve repeat customers?",
    "Which customers are most valuable?",
    "What should I fix first?",
  ];

  // ── FIX: Only auto-scroll when NEW messages added, not on mount ──
  useEffect(() => {
    if (isFirstRef.current) {
      isFirstRef.current = false;
      return; // skip scroll on first render
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = async (prompt?: string) => {
    const finalMessage = prompt || message;
    if (!finalMessage.trim()) return;

    const updatedMessages = [
      ...messages,
      { role: "user" as const, content: finalMessage },
    ];
    setMessages(updatedMessages);
    setMessage("");
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: finalMessage,
          history: updatedMessages,
          context: {
            metrics:      report?.metrics || {},
            insights:     report?.ai_summary || "",
            schema_profile: {
              monthly_revenue_forecast: report?.monthly_revenue_forecast,
              predicted_churn_risk:     report?.predicted_churn_risk,
              repeat_customer_rate:     report?.repeat_customer_rate,
              customer_health_score:    report?.customer_health_score,
              money_leaks:              report?.money_leaks,
              customer_segments:        report?.customer_segments,
            },
          },
        }),
      });

      if (!res.ok) throw new Error("Chat request failed");
      const data = await res.json();
      setMessages(prev => [...prev, {
        role: "assistant",
        content: data.response || "No response generated.",
      }]);
    } catch (err) {
      console.error("AI Copilot failed:", err);
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "Something went wrong while generating insights.",
      }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-3xl border border-white/[0.06] bg-white/[0.03] overflow-hidden backdrop-blur-xl">

      {/* HEADER */}
      <div className="p-6 border-b border-white/[0.06] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 flex items-center justify-center">
            <Sparkles size={22} className="text-indigo-400" />
          </div>
          <div>
            <h3 className="text-lg font-black text-white">AI Business Copilot</h3>
            <p className="text-xs text-slate-500 mt-1">Grounded in your real business data</p>
          </div>
        </div>
        <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          LIVE CONTEXT
        </div>
      </div>

      {/* SUGGESTED PROMPTS */}
      <div className="p-4 border-b border-white/[0.06]">
        <div className="flex flex-wrap gap-2">
          {prompts.map((p, i) => (
            <button key={i} onClick={() => sendMessage(p)}
              className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:bg-indigo-500/10 hover:border-indigo-500/20 transition-all text-xs text-slate-300 flex items-center gap-2">
              <Wand2 size={12} /> {p}
            </button>
          ))}
        </div>
      </div>

      {/* CHAT */}
      <div className="h-[420px] overflow-y-auto p-6 space-y-4">
        <AnimatePresence>
          {messages.map((msg, index) => (
            <motion.div key={index}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>

              {msg.role === "assistant" && (
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                  <Bot size={18} className="text-indigo-400" />
                </div>
              )}

              <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                msg.role === "user"
                  ? "bg-indigo-600 text-white"
                  : "bg-white/[0.03] border border-white/[0.06] text-slate-200"
              }`}>
                {msg.content}
              </div>

              {msg.role === "user" && (
                <div className="w-10 h-10 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center shrink-0">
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