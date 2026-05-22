"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Sparkles, Zap, ArrowRight, LayoutDashboard,
  TrendingUp, ShieldAlert, Users, BarChart3,
  Store, Crown, PlayCircle, CheckCircle2,
  ArrowUpRight, X, Loader2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// ─────────────────────────────────────────────
// ATOMS
// ─────────────────────────────────────────────
function FeatureCard({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="p-8 rounded-[32px] bg-white/[0.03] border border-white/[0.06] hover:border-indigo-500/30 transition-all duration-300 group backdrop-blur-xl h-full min-h-[220px]">
      <div className="w-14 h-14 rounded-2xl bg-white/[0.04] flex items-center justify-center mb-6 border border-white/[0.05] group-hover:scale-110 transition-transform">
        {icon}
      </div>
      <h3 className="text-2xl font-black mb-4 text-white">{title}</h3>
      <p className="text-slate-400 text-sm leading-relaxed">{desc}</p>
    </div>
  );
}

function MiniStat({ label, value, tone = "indigo" }: { label: string; value: string; tone?: string }) {
  const tones: Record<string, string> = {
    indigo: "text-indigo-400", emerald: "text-emerald-400",
    amber: "text-amber-400",   red: "text-red-400",
  };
  return (
    <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-4">
      <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500 mb-2">{label}</p>
      <div className={`text-2xl font-black ${tones[tone] ?? tones.indigo}`}>{value}</div>
    </div>
  );
}

// ─────────────────────────────────────────────
// UPGRADE MODAL — wires directly to Stripe
// ─────────────────────────────────────────────
function UpgradeModal({ onClose, userId, userEmail }: {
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
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, plan, email: userEmail }),
      });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else throw new Error(data.detail || "No checkout URL");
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
          <button onClick={onClose} className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors">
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
            <p className="text-[11px] text-slate-600 mb-5">~₹2,400/mo · cancel anytime</p>
            <ul className="space-y-2.5 text-sm text-slate-400 mb-6 flex-1">
              {[
                "10 analyses per month",
                "Revenue forecasting",
                "Churn detection",
                "Customer risk alerts",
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
              {loading === "starter" ? <><Loader2 size={14} className="animate-spin" /> Processing...</> : <>Get Starter <ArrowRight size={14} /></>}
            </button>
          </div>

          {/* Pro */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-indigo-500/15 to-violet-500/10 border border-indigo-500/25 flex flex-col relative overflow-hidden">
            <div className="absolute top-4 right-4">
              <span className="px-2.5 py-1 rounded-full bg-indigo-500 text-white text-[10px] font-black uppercase tracking-widest">Most Popular</span>
            </div>
            <p className="text-xs uppercase tracking-widest text-indigo-400 font-bold mb-3">Pro</p>
            <div className="flex items-end gap-1 mb-1">
              <span className="text-4xl font-black text-white">$49</span>
              <span className="text-slate-400 mb-1 text-sm">/ month</span>
            </div>
            <p className="text-[11px] text-slate-500 mb-5">~₹4,100/mo · cancel anytime</p>
            <ul className="space-y-2.5 text-sm text-slate-300 mb-6 flex-1">
              {[
                "Unlimited analyses",
                "Shopify auto-sync (daily)",
                "Priority AI processing",
                "VIP customer tracking",
                "Money leak detection",
                "Weekly AI email digest",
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
              {loading === "pro" ? <><Loader2 size={14} className="animate-spin" /> Processing...</> : <>Get Pro <ArrowRight size={14} /></>}
            </button>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-600 mt-5">
          Secure payment via Stripe · Cancel anytime · No hidden fees
        </p>
      </motion.div>
    </div>
  );
}

// ─────────────────────────────────────────────
// MAIN LANDING PAGE
// ─────────────────────────────────────────────
export default function LandingPage() {
  const router = useRouter();
  const [isLoggedIn,    setIsLoggedIn]    = useState(false);
  const [checkingAuth,  setCheckingAuth]  = useState(true);
  const [showUpgrade,   setShowUpgrade]   = useState(false);
  const [userId,        setUserId]        = useState("");
  const [userEmail,     setUserEmail]     = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setIsLoggedIn(!!data.session);
      setUserId(data.session?.user.id || "");
      setUserEmail(data.session?.user.email || "");
      setCheckingAuth(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && event === "SIGNED_IN") {
        setIsLoggedIn(true);
        setUserId(session.user.id);
        setUserEmail(session.user.email || "");
        router.push("/dashboard");
      } else if (!session) {
        setIsLoggedIn(false);
      }
    });
    return () => subscription.unsubscribe();
  }, [router]);

  const handlePricingClick = (plan: "starter" | "pro") => {
    if (!isLoggedIn) { router.push("/login"); return; }
    setShowUpgrade(true);
  };

  const primaryHref = isLoggedIn ? "/dashboard" : "/login";

  return (
    <div className="min-h-screen bg-[#050507] text-white overflow-hidden">
      {showUpgrade && (
        <UpgradeModal onClose={() => setShowUpgrade(false)} userId={userId} userEmail={userEmail} />
      )}

      {/* BG glows */}
      <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="fixed bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-600/10 blur-[120px] rounded-full pointer-events-none" />

      {/* Nav */}
      <nav className="flex items-center justify-between px-6 md:px-8 py-6 max-w-7xl mx-auto relative z-20">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Sparkles size={20} />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight">
              DATAAGENT <span className="text-indigo-500">X</span>
            </h1>
            <p className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mt-1">
              Shopify Revenue Intelligence
            </p>
          </div>
        </div>
        {!checkingAuth && (
          <div className="flex items-center gap-3">
            <Link href={primaryHref}
              className="px-4 md:px-5 py-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] text-sm font-semibold hover:bg-white/[0.06] transition-all flex items-center gap-2">
              {isLoggedIn ? <><LayoutDashboard size={16} /> Dashboard</> : "Sign In"}
            </Link>
          </div>
        )}
      </nav>

      <main className="max-w-7xl mx-auto px-6 md:px-8 pt-10 md:pt-16 pb-24 relative z-10">

        {/* Hero */}
        <section className="text-center max-w-5xl mx-auto">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-indigo-400 text-xs font-bold tracking-widest uppercase mb-7">
            <Zap size={14} /> AI-powered Shopify intelligence
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 }}
            className="text-5xl md:text-7xl font-black tracking-tight leading-[0.95] mb-6">
            Detect revenue leaks,<br />
            <span className="text-indigo-500">predict churn,</span> and grow your store.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}
            className="text-lg md:text-xl text-slate-400 max-w-3xl mx-auto leading-relaxed mb-10">
            DataAgent X turns Shopify data into executive-style intelligence: revenue forecasts,
            churn warnings, VIP customers, and money leak detection in minutes.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href={primaryHref}
              className="px-8 md:px-10 py-4 md:py-5 bg-white text-black rounded-2xl font-black text-base md:text-lg flex items-center gap-3 hover:bg-slate-200 transition-all shadow-lg shadow-white/10">
              {isLoggedIn ? "Go To Dashboard" : "Start Free Trial"} <ArrowRight size={20} />
            </Link>
            <a href="#demo"
              className="px-8 md:px-10 py-4 md:py-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-all text-base md:text-lg font-semibold flex items-center gap-3">
              <PlayCircle size={20} /> See How It Works
            </a>
          </motion.div>
        </section>

        {/* Trust strip */}
        <section className="mt-16 md:mt-20 grid grid-cols-2 md:grid-cols-4 gap-4">
          <MiniStat label="Revenue Forecast" value="7-Day"  tone="emerald" />
          <MiniStat label="Churn Alerts"     value="Live"   tone="red" />
          <MiniStat label="VIP Tracking"     value="Ready"  tone="amber" />
          <MiniStat label="Shopify Sync"     value="Auto"   tone="indigo" />
        </section>
        {/* How it works — Interactive Steps */}
        <section id="demo" className="mt-24 md:mt-28">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-indigo-400 text-xs font-bold tracking-widest uppercase mb-5">
              How It Works
            </div>
            <h2 className="text-4xl md:text-5xl font-black leading-tight mb-4">
              From raw data to<br />
              <span className="text-indigo-500">executive intelligence</span> in 60 seconds.
            </h2>
            <p className="text-slate-400 text-base leading-relaxed">
              No setup. No integrations required. Just upload your Shopify export and get a full AI report instantly.
            </p>
          </div>
        
          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto relative">
            
            {/* Connector line */}
            <div className="hidden md:block absolute top-12 left-[33%] right-[33%] h-px bg-gradient-to-r from-indigo-500/30 via-indigo-500/60 to-indigo-500/30" />
        
            {[
              {
                step: "01",
                icon: "📁",
                title: "Upload Your Data",
                desc: "Export your Shopify orders as CSV — or connect your store directly. Takes 30 seconds.",
                detail: "Supports: orders CSV, customer CSV, Shopify direct sync",
                color: "from-indigo-500/20 to-indigo-500/5",
                border: "border-indigo-500/20",
              },
              {
                step: "02",
                icon: "🤖",
                title: "AI Analyzes Everything",
                desc: "Our ML models train on your data, detect patterns, and flag risks automatically.",
                detail: "XGBoost + LightGBM ensemble, OpenAI insights layer",
                color: "from-violet-500/20 to-violet-500/5",
                border: "border-violet-500/20",
              },
              {
                step: "03",
                icon: "📊",
                title: "Get Actionable Report",
                desc: "See exactly which customers will churn, where revenue is leaking, and what to fix first.",
                detail: "Churn scores, VIP list, revenue forecast, AI copilot",
                color: "from-emerald-500/20 to-emerald-500/5",
                border: "border-emerald-500/20",
              },
            ].map((item, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.15 }}
                className={`relative p-8 rounded-[32px] bg-gradient-to-b ${item.color} border ${item.border} backdrop-blur-xl`}
              >
                <div className="flex items-center justify-between mb-6">
                  <span className="text-4xl">{item.icon}</span>
                  <span className="text-[10px] font-black text-slate-600 tracking-widest">STEP {item.step}</span>
                </div>
                <h3 className="text-xl font-black text-white mb-3">{item.title}</h3>
                <p className="text-slate-400 text-sm leading-relaxed mb-4">{item.desc}</p>
                <p className="text-[11px] text-slate-600 border-t border-white/5 pt-4">{item.detail}</p>
              </motion.div>
            ))}
          </div>
        
          {/* What you get */}
          <div className="mt-16 max-w-4xl mx-auto grid md:grid-cols-2 gap-4">
            {[
              { icon: "🎯", title: "Churn Risk Scores", desc: "Every customer gets a churn probability score with explanation." },
              { icon: "💰", title: "Revenue Forecast", desc: "7-day revenue prediction with confidence bands." },
              { icon: "👑", title: "VIP Customer List", desc: "Your top buyers ranked by lifetime value and loyalty." },
              { icon: "🔍", title: "Money Leak Detection", desc: "Spots discount dependency, concentration risk, weak retention." },
              { icon: "🤖", title: "AI Business Copilot", desc: "Ask anything about your store — get data-grounded answers." },
              { icon: "📄", title: "PDF Export", desc: "Download executive-style report to share with your team." },
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05] hover:border-white/[0.10] transition-all">
                <span className="text-2xl flex-shrink-0">{item.icon}</span>
                <div>
                  <h4 className="font-bold text-white text-sm mb-1">{item.title}</h4>
                  <p className="text-slate-500 text-xs leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section className="mt-24 md:mt-32">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-slate-400 text-xs font-bold tracking-widest uppercase mb-5">
              Core Features
            </div>
            <h2 className="text-3xl md:text-4xl font-black mb-4">Built for founders who care about revenue, not charts.</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            <FeatureCard icon={<TrendingUp className="text-indigo-400" />} title="Revenue Forecasting"
              desc="Predict next-week revenue with confidence intervals and simple trend views." />
            <FeatureCard icon={<Users className="text-indigo-400" />} title="Customer Churn Detection"
              desc="Flag at-risk customers, explain why they matter, and help you act early." />
            <FeatureCard icon={<ShieldAlert className="text-indigo-400" />} title="Revenue Leak Intelligence"
              desc="Detect weak repeat purchases, concentration risk, and discount dependency." />
          </div>
        </section>

        {/* How it works */}
        <section className="mt-24 md:mt-32">
          <div className="grid lg:grid-cols-3 gap-6">
            {[
              { icon: <Store className="text-emerald-400" />, step: "1. Connect Shopify", desc: "Add your store once. DataAgent X reads your data and prepares an intelligence report." },
              { icon: <BarChart3 className="text-indigo-400" />, step: "2. AI Analyzes", desc: "Forecast revenue, identify churn risk, and surface growth drivers automatically." },
              { icon: <Crown className="text-amber-400" />, step: "3. Take Action", desc: "Use clear recommendations to improve retention, reduce risk, and grow repeat revenue." },
            ].map(item => (
              <div key={item.step} className="p-8 rounded-[32px] bg-white/[0.03] border border-white/[0.06] backdrop-blur-xl">
                <div className="w-14 h-14 rounded-2xl bg-white/[0.04] flex items-center justify-center mb-6 border border-white/[0.05]">
                  {item.icon}
                </div>
                <h3 className="text-2xl font-black mb-3">{item.step}</h3>
                <p className="text-slate-400 text-sm leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── PRICING ── */}
        <section id="pricing" className="mt-24 md:mt-32">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-slate-400 text-xs font-bold tracking-widest uppercase mb-5">
              Pricing
            </div>
            <h2 className="text-3xl md:text-4xl font-black mb-4">
              Pay once it saves you money.
            </h2>
            <p className="text-slate-500 text-base md:text-lg leading-relaxed">
              If DataAgent X finds one at-risk customer you save — it pays for itself.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">

            {/* Free */}
            <div className="p-8 rounded-[32px] bg-white/[0.02] border border-white/[0.06] backdrop-blur-xl flex flex-col">
              <p className="text-xs uppercase tracking-widest text-slate-500 font-bold mb-4">Free</p>
              <div className="flex items-end gap-2 mb-1">
                <h3 className="text-4xl font-black">$0</h3>
              </div>
              <p className="text-[11px] text-slate-600 mb-6">No card required</p>
              <ul className="space-y-3 text-sm text-slate-500 mb-8 flex-1">
                {["3 analyses total", "CSV upload only", "Basic insights", "No Shopify sync"].map(f => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-slate-600 flex-shrink-0" /> {f}
                  </li>
                ))}
              </ul>
              <Link href="/login"
                className="w-full py-3 rounded-2xl bg-white/5 border border-white/10 text-slate-400 font-black text-sm text-center hover:bg-white/10 transition-all">
                Start Free
              </Link>
            </div>

            {/* Starter */}
            <div className="p-8 rounded-[32px] bg-white/[0.03] border border-white/[0.07] backdrop-blur-xl flex flex-col">
              <p className="text-xs uppercase tracking-widest text-slate-500 font-bold mb-4">Starter</p>
              <div className="flex items-end gap-2 mb-1">
                <h3 className="text-4xl font-black">$29</h3>
                <span className="text-slate-500 mb-1">/ mo</span>
              </div>
              <p className="text-[11px] text-slate-600 mb-6">~₹2,400/mo · cancel anytime</p>
              <ul className="space-y-3 text-sm text-slate-400 mb-8 flex-1">
                {[
                  "10 analyses / month",
                  "Revenue forecasting",
                  "Churn detection",
                  "Customer risk alerts",
                  "PDF export",
                  "Email support",
                ].map(f => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-400 flex-shrink-0" /> {f}
                  </li>
                ))}
              </ul>
              <button onClick={() => handlePricingClick("starter")}
                className="w-full py-3 rounded-2xl bg-white text-black font-black text-sm hover:bg-slate-100 transition-all flex items-center justify-center gap-2">
                Get Starter <ArrowUpRight size={14} />
              </button>
            </div>

            {/* Pro */}
            <div className="p-8 rounded-[32px] bg-gradient-to-br from-indigo-500/15 to-violet-500/10 border border-indigo-500/25 backdrop-blur-xl flex flex-col relative overflow-hidden">
              <div className="absolute top-5 right-5">
                <span className="px-2.5 py-1 rounded-full bg-indigo-500 text-white text-[10px] font-black uppercase tracking-widest">
                  Best Value
                </span>
              </div>
              <p className="text-xs uppercase tracking-widest text-indigo-400 font-bold mb-4">Pro</p>
              <div className="flex items-end gap-2 mb-1">
                <h3 className="text-4xl font-black">$49</h3>
                <span className="text-slate-400 mb-1">/ mo</span>
              </div>
              <p className="text-[11px] text-slate-500 mb-6">~₹4,100/mo · cancel anytime</p>
              <ul className="space-y-3 text-sm text-slate-300 mb-8 flex-1">
                {[
                  "Unlimited analyses",
                  "Shopify auto-sync (daily)",
                  "VIP customer tracking",
                  "Money leak detection",
                  "Weekly AI email digest",
                  "PDF & CSV export",
                  "Priority AI processing",
                  "Priority support",
                ].map(f => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-400 flex-shrink-0" /> {f}
                  </li>
                ))}
              </ul>
              <button onClick={() => handlePricingClick("pro")}
                className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm transition-all flex items-center justify-center gap-2">
                Get Pro <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* ROI callout */}
          <div className="mt-8 max-w-2xl mx-auto text-center p-6 rounded-2xl bg-emerald-500/5 border border-emerald-500/15">
            <p className="text-emerald-400 text-sm font-semibold">
              💡 If DataAgent X identifies one high-risk customer who makes a ₹3,000 purchase after your win-back campaign — it pays for 2 months of Pro.
            </p>
          </div>
        </section>

        {/* Final CTA */}
        <section className="mt-24 md:mt-32 text-center">
          <div className="max-w-4xl mx-auto rounded-[36px] border border-white/[0.08] bg-white/[0.03] backdrop-blur-xl p-10 md:p-14">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-bold tracking-widest uppercase mb-5">
              Built for ecommerce growth
            </div>
            <h2 className="text-3xl md:text-5xl font-black leading-tight mb-5">
              Your store already has the data.<br /> Now use it to grow faster.
            </h2>
            <p className="text-slate-400 text-base md:text-lg max-w-2xl mx-auto leading-relaxed mb-8">
              Connect Shopify, generate your first report, and see exactly what is hurting revenue and what to fix next.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link href={primaryHref}
                className="px-8 py-4 bg-white text-black rounded-2xl font-black hover:bg-slate-200 transition-all flex items-center gap-3">
                {isLoggedIn ? "Go To Dashboard" : "Start Free Trial"} <ArrowRight size={18} />
              </Link>
              <a href="#pricing"
                className="px-8 py-4 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-all font-semibold flex items-center gap-3">
                View Pricing
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="px-6 md:px-8 pb-10 text-center text-xs text-slate-600">
        © {new Date().getFullYear()} DataAgent X · Built for Shopify growth teams ·{" "}
        <span className="hover:text-slate-400 cursor-pointer transition-colors">Privacy</span>
        {" · "}
        <span className="hover:text-slate-400 cursor-pointer transition-colors">Terms</span>
      </footer>
    </div>
  );
}
