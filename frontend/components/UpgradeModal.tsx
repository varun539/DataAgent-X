"use client";

import { useState } from "react";
import { X, CheckCircle2, ArrowRight, Loader2 } from "lucide-react";
import { motion } from "framer-motion";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function UpgradeModal({ onClose, userId, userEmail }: {
  onClose: () => void;
  userId: string;
  userEmail: string;
}) {
  const [loading, setLoading] = useState<string | null>(null);

  const checkout = async (plan: "starter" | "pro") => {
    if (!userId) { window.location.href = "/login"; return; }
    setLoading(plan);
    try {
      const res  = await fetch(`${API_URL}/billing/create-checkout`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ user_id: userId, plan, email: userEmail }),
      });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else throw new Error(data.detail || "No checkout URL returned");
    } catch (err) {
      alert("Checkout failed. Please try again.");
      setLoading(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-[#0d0d14] border border-white/10 rounded-3xl p-8 max-w-3xl w-full shadow-2xl"
      >
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-black text-white">Upgrade DataAgent X</h2>
            <p className="text-slate-500 text-sm mt-1">Choose the plan that fits your store</p>
          </div>
          <button onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-5">

          {/* Starter */}
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/[0.07] flex flex-col">
            <p className="text-xs uppercase tracking-widest text-slate-500 font-bold mb-3">Starter</p>
            <div className="flex items-end gap-1 mb-1">
              <span className="text-4xl font-black text-white">$29</span>
              <span className="text-slate-500 mb-1 text-sm">/ month</span>
            </div>
            <p className="text-[11px] text-slate-600 mb-5">cancel anytime</p>
            <ul className="space-y-2.5 text-sm text-slate-400 mb-6 flex-1">
              {[
                "10 analyses per month",
                "Revenue forecasting",
                "Churn detection",
                "Customer risk alerts",
                "VIP customer tracking",
                "Money leak detection",
                "PDF export",
                "Email support",
              ].map(f => (
                <li key={f} className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-400 flex-shrink-0" /> {f}
                </li>
              ))}
            </ul>
            <button
              onClick={() => checkout("starter")}
              disabled={loading === "starter"}
              className="w-full py-3 rounded-xl bg-white text-black font-black text-sm hover:bg-slate-100 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading === "starter"
                ? <><Loader2 size={14} className="animate-spin" /> Processing...</>
                : <>Get Starter <ArrowRight size={14} /></>}
            </button>
          </div>

          {/* Pro */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-indigo-500/15 to-violet-500/10 border border-indigo-500/25 flex flex-col relative overflow-hidden">
            <div className="absolute top-4 right-4">
              <span className="px-2.5 py-1 rounded-full bg-indigo-500 text-white text-[10px] font-black uppercase tracking-widest">
                Most Popular
              </span>
            </div>
            <p className="text-xs uppercase tracking-widest text-indigo-400 font-bold mb-3">Pro</p>
            <div className="flex items-end gap-1 mb-1">
              <span className="text-4xl font-black text-white">$49</span>
              <span className="text-slate-400 mb-1 text-sm">/ month</span>
            </div>
            <p className="text-[11px] text-slate-500 mb-5">cancel anytime</p>
            <ul className="space-y-2.5 text-sm text-slate-300 mb-6 flex-1">
              {[
                "Unlimited analyses",
                "Shopify auto-sync (daily)",
                "Priority AI processing",
                "VIP customer tracking",
                "Money leak detection",
                "AI Business Copilot",
                "PDF & CSV export",
                "Priority support",
              ].map(f => (
                <li key={f} className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-400 flex-shrink-0" /> {f}
                </li>
              ))}
            </ul>
            <button
              onClick={() => checkout("pro")}
              disabled={loading === "pro"}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading === "pro"
                ? <><Loader2 size={14} className="animate-spin" /> Processing...</>
                : <>Get Pro <ArrowRight size={14} /></>}
            </button>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-600 mt-5">
          Secure payment via Lemon Squeezy · Cancel anytime · No hidden fees
        </p>
      </motion.div>
    </div>
  );
}
