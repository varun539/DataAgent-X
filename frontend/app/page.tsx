"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Sparkles,
  Zap,
  ArrowRight,
  LayoutDashboard,
  TrendingUp,
  ShieldAlert,
  Users,
  BarChart3,
  Store,
  Crown,
  PlayCircle,
  CheckCircle2,
  ArrowUpRight,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import UpgradeModal from "@/components/UpgradeModal";

function MiniStat({
  label,
  value,
  tone = "indigo",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  const tones: Record<string, string> = {
    indigo: "text-indigo-400",
    emerald: "text-emerald-400",
    amber: "text-amber-400",
    red: "text-red-400",
  };

  return (
    <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-4">
      <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500 mb-2">
        {label}
      </p>

      <div
        className={`text-2xl font-black ${
          tones[tone] ?? tones.indigo
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function PricingFeature({ text }: { text: string }) {
  return (
    <li className="flex items-start gap-2">
      <CheckCircle2
        size={14}
        className="text-emerald-400 flex-shrink-0 mt-0.5"
      />
      <span>{text}</span>
    </li>
  );
}

export default function LandingPage() {
  const router = useRouter();

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [userId, setUserId] = useState("");
  const [userEmail, setUserEmail] = useState("");

  useEffect(() => {
    // Capture referral code using first-touch attribution.
    // Never overwrite an existing referral code.
    const params = new URLSearchParams(window.location.search);
    const referralCode = params.get("ref")?.trim().toUpperCase();

    if (referralCode && !localStorage.getItem("dax_referral_code")) {
      localStorage.setItem("dax_referral_code", referralCode);
    }

    supabase.auth.getSession().then(({ data }) => {
      setIsLoggedIn(!!data.session);
      setUserId(data.session?.user.id || "");
      setUserEmail(data.session?.user.email || "");
      setCheckingAuth(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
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

  const handlePricingClick = () => {
    if (!isLoggedIn) {
      router.push("/login");
      return;
    }

    setShowUpgrade(true);
  };

  const primaryHref = isLoggedIn ? "/dashboard" : "/login";

  return (
    <div className="min-h-screen bg-[#050507] text-white overflow-hidden">
      {showUpgrade && (
        <UpgradeModal
          onClose={() => setShowUpgrade(false)}
          userId={userId}
          userEmail={userEmail}
        />
      )}

      <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="fixed bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-600/10 blur-[120px] rounded-full pointer-events-none" />

      {/* NAV */}
      <nav className="flex items-center justify-between px-6 md:px-8 py-6 max-w-7xl mx-auto relative z-20">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Sparkles size={20} />
          </div>

          <h1 className="text-xl md:text-2xl font-black tracking-tight">
            DATAAGENT <span className="text-indigo-500">X</span>
          </h1>
        </div>

        {!checkingAuth && (
          <Link
            href={primaryHref}
            className="px-4 md:px-5 py-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] text-sm font-semibold hover:bg-white/[0.06] transition-all flex items-center gap-2"
          >
            {isLoggedIn ? (
              <>
                <LayoutDashboard size={16} />
                Dashboard
              </>
            ) : (
              "Sign In"
            )}
          </Link>
        )}
      </nav>

      <main className="max-w-7xl mx-auto px-6 md:px-8 pt-10 md:pt-16 pb-24 relative z-10">
        {/* HERO */}
        <section className="text-center max-w-5xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-indigo-400 text-xs font-bold tracking-widest uppercase mb-7"
          >
            <Zap size={14} />
            AI-powered Customer & Revenue Intelligence
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 }}
            className="text-5xl md:text-7xl font-black tracking-tight leading-[0.95] mb-6"
          >
            Know which customers
            <br />
            <span className="text-indigo-500">are about to leave</span>
            <br />
            before they do.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12 }}
            className="text-lg md:text-xl text-slate-400 max-w-3xl mx-auto leading-relaxed mb-4"
          >
            DataAgent X scans your store and tells you exactly which
            customers are quietly disappearing, where your revenue is
            leaking, and what to do about it — in plain English. No data
            team needed.
          </motion.p>

          <p className="text-sm text-slate-500 mb-10">
            Works with Shopify exports, ecommerce CSVs, and customer
            transaction data.
          </p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            <Link
              href={primaryHref}
              className="px-8 md:px-10 py-4 md:py-5 bg-white text-black rounded-2xl font-black text-base md:text-lg flex items-center gap-3 hover:bg-slate-200 transition-all shadow-lg shadow-white/10"
            >
              {isLoggedIn ? "Go To Dashboard" : "Try Free for 7 Days"}
              <ArrowRight size={20} />
            </Link>

            <a
              href="#video"
              className="px-8 md:px-10 py-4 md:py-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-all text-base md:text-lg font-semibold flex items-center gap-3"
            >
              <PlayCircle size={20} />
              Watch Demo
            </a>
          </motion.div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            className="mt-5 text-xs text-slate-600"
          >
            7-day free trial · No credit card required · Cancel anytime
          </motion.p>
        </section>

        {/* TRUST STRIP */}
        <section className="mt-16 md:mt-20 grid grid-cols-2 md:grid-cols-4 gap-4">
          <MiniStat
            label="Revenue Forecast"
            value="7-Day"
            tone="emerald"
          />
          <MiniStat
            label="Leaving Customers"
            value="Live"
            tone="red"
          />
          <MiniStat
            label="VIP Tracking"
            value="Ready"
            tone="amber"
          />
          <MiniStat
            label="Shopify Sync"
            value="Auto"
            tone="indigo"
          />
        </section>

        {/* VIDEO */}
        <section id="video" className="mt-24 md:mt-32">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-indigo-400 text-xs font-bold tracking-widest uppercase mb-5">
              <PlayCircle size={14} />
              See It In Action
            </div>

            <h2 className="text-4xl md:text-5xl font-black leading-tight mb-4">
              Watch DataAgent X
              <br />
              <span className="text-indigo-500">
                find your at-risk customers
              </span>{" "}
              live.
            </h2>

            <p className="text-slate-400 text-base">
              Few minutes. Real data. Real AI insights. No technical skills
              required.
            </p>
          </div>

          <div className="max-w-4xl mx-auto">
            <div
              className="relative rounded-[28px] overflow-hidden border border-white/[0.08] shadow-2xl shadow-indigo-500/10"
              style={{ paddingBottom: "56.25%", height: 0 }}
            >
              <iframe
                src="https://www.youtube.com/embed/yTrNttTJVxo?rel=0&modestbranding=1&color=white"
                title="DataAgent X Demo"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="absolute top-0 left-0 w-full h-full"
              />
            </div>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href={primaryHref}
                className="px-8 py-4 bg-white text-black rounded-2xl font-black hover:bg-slate-200 transition-all flex items-center gap-3"
              >
                Try Free for 7 Days
                <ArrowRight size={18} />
              </Link>

              <a
                href="#pricing"
                className="px-8 py-4 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-all font-semibold"
              >
                View Pricing
              </a>
            </div>
          </div>
        </section>

        {/* PAIN POINT */}
        <section className="mt-24 md:mt-32">
          <div className="max-w-4xl mx-auto rounded-[32px] bg-red-500/5 border border-red-500/15 p-10 md:p-14 text-center">
            <p className="text-red-400 text-xs font-black uppercase tracking-widest mb-4">
              The problem every store has
            </p>

            <h2 className="text-3xl md:text-4xl font-black mb-6 leading-tight">
              Your store is losing customers
              <br />
              <span className="text-red-400">
                and you have no idea it's happening.
              </span>
            </h2>

            <p className="text-slate-400 text-base md:text-lg leading-relaxed max-w-2xl mx-auto">
              The average store loses{" "}
              <strong className="text-white">$3 out of every $10</strong> in
              revenue to customers who quietly stop buying. No complaint. No
              warning. They just disappear — and you only notice months later
              when revenue drops.
            </p>

            <div className="mt-8 grid md:grid-cols-3 gap-4 text-left">
              {[
                {
                  emoji: "😶",
                  title: "They leave silently",
                  desc: "No email. No complaint. They just stop buying one day.",
                },
                {
                  emoji: "📉",
                  title: "Revenue drops slowly",
                  desc: "You notice it weeks later when it's already too late to act.",
                },
                {
                  emoji: "💸",
                  title: "You spend on ads instead",
                  desc: "Getting new customers costs 5x more than keeping existing ones.",
                },
              ].map((item, i) => (
                <div
                  key={i}
                  className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.06]"
                >
                  <span className="text-2xl mb-3 block">{item.emoji}</span>
                  <h4 className="font-black text-white mb-2">
                    {item.title}
                  </h4>
                  <p className="text-slate-500 text-sm leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="demo" className="mt-24 md:mt-32">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-indigo-400 text-xs font-bold tracking-widest uppercase mb-5">
              How It Works
            </div>

            <h2 className="text-4xl md:text-5xl font-black leading-tight mb-4">
              From your store data to
              <br />
              <span className="text-indigo-500">
                clear answers in minutes.
              </span>
            </h2>

            <p className="text-slate-400 text-base leading-relaxed">
              No setup. No technical knowledge needed. Just upload your data
              and get answers instantly.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto relative">
            <div className="hidden md:block absolute top-12 left-[33%] right-[33%] h-px bg-gradient-to-r from-indigo-500/30 via-indigo-500/60 to-indigo-500/30" />

            {[
              {
                step: "01",
                icon: "📁",
                title: "Upload Your Store Data",
                desc: "Upload customer, order, or revenue data as a CSV — or connect Shopify for automatic syncing. Takes less than 60 seconds.",
                detail:
                  "Supports: Shopify exports, ecommerce CSVs, customer transaction data, and direct Shopify integration.",
                color: "from-indigo-500/20 to-indigo-500/5",
                border: "border-indigo-500/20",
              },
              {
                step: "02",
                icon: "🤖",
                title: "AI Scans Everything",
                desc: "Our AI reads every order, every customer, every pattern — and flags what needs your attention.",
                detail:
                  "Machine learning models + GPT-4o insights — all running on your real data",
                color: "from-violet-500/20 to-violet-500/5",
                border: "border-violet-500/20",
              },
              {
                step: "03",
                icon: "📊",
                title: "Get Clear Answers",
                desc: "See which customers are about to leave, where money is leaking, and exactly what to do next.",
                detail:
                  "Plain English report — no jargon, no confusing charts, just actions",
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
                  <span className="text-[10px] font-black text-slate-600 tracking-widest">
                    STEP {item.step}
                  </span>
                </div>

                <h3 className="text-xl font-black text-white mb-3">
                  {item.title}
                </h3>

                <p className="text-slate-400 text-sm leading-relaxed mb-4">
                  {item.desc}
                </p>

                <p className="text-[11px] text-slate-600 border-t border-white/5 pt-4">
                  {item.detail}
                </p>
              </motion.div>
            ))}
          </div>

          <div className="mt-16 max-w-4xl mx-auto grid md:grid-cols-2 gap-4">
            {[
              {
                icon: "🚨",
                title: "Customers About to Leave",
                desc: "Every customer gets a risk score. See who's about to disappear before they do.",
              },
              {
                icon: "💰",
                title: "Revenue Forecast",
                desc: "Know what your next 7 days and next month will look like — before it happens.",
              },
              {
                icon: "👑",
                title: "Your Most Valuable Customers",
                desc: "See who your top buyers are, ranked by total spend and loyalty.",
              },
              {
                icon: "🔍",
                title: "Where Money Is Leaking",
                desc: "Find the silent revenue drains — discount overuse, weak repeat rates, concentration risk.",
              },
              {
                icon: "🤖",
                title: "Ask Anything About Your Store",
                desc: "Type any question in plain English and get an instant data-backed answer.",
              },
              {
                icon: "📄",
                title: "Download Full Report as PDF",
                desc: "One click to get a beautiful professional report you can share with anyone.",
              },
            ].map((item, i) => (
              <div
                key={i}
                className="flex items-start gap-4 p-5 rounded-2xl bg-white/[0.02] border border-white/[0.05] hover:border-white/[0.10] transition-all"
              >
                <span className="text-2xl flex-shrink-0">{item.icon}</span>

                <div>
                  <h4 className="font-bold text-white text-sm mb-1">
                    {item.title}
                  </h4>

                  <p className="text-slate-500 text-xs leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* FEATURES */}
        <section className="mt-24 md:mt-32">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-slate-400 text-xs font-bold tracking-widest uppercase mb-5">
              Core Features
            </div>

            <h2 className="text-3xl md:text-4xl font-black mb-4">
              Built for store owners who want answers, not more charts.
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                icon: <TrendingUp className="text-indigo-400" size={24} />,
                title: "Revenue Forecasting",
                desc: "See your next 7 days of revenue with confidence ranges. Plan your week before it starts.",
              },
              {
                icon: <Users className="text-red-400" size={24} />,
                title: "Customers About to Leave",
                desc: "AI flags every customer who shows signs of leaving — with exact days since last order and risk score.",
              },
              {
                icon: <ShieldAlert className="text-amber-400" size={24} />,
                title: "Money Leak Detection",
                desc: "Find where your revenue silently disappears — discount dependency, weak retention, revenue concentration.",
              },
              {
                icon: <Crown className="text-amber-400" size={24} />,
                title: "VIP Customer Tracking",
                desc: "Your top buyers ranked by lifetime value. Know who to protect, reward, and never lose.",
              },
              {
                icon: <BarChart3 className="text-indigo-400" size={24} />,
                title: "AI Business Copilot",
                desc: "Ask anything — 'Which product drives most revenue?' — and get an instant answer based on your real data.",
              },
              {
                icon: <Store className="text-emerald-400" size={24} />,
                title: "Shopify Auto-Sync",
                desc: "Connect your Shopify store once and DataAgent X syncs automatically every week. Always up to date.",
              },
            ].map((item, i) => (
              <div
                key={i}
                className="p-8 rounded-[32px] bg-white/[0.03] border border-white/[0.06] hover:border-indigo-500/30 transition-all duration-300 group backdrop-blur-xl"
              >
                <div className="w-14 h-14 rounded-2xl bg-white/[0.04] flex items-center justify-center mb-6 border border-white/[0.05] group-hover:scale-110 transition-transform">
                  {item.icon}
                </div>

                <h3 className="text-xl font-black mb-3 text-white">
                  {item.title}
                </h3>

                <p className="text-slate-400 text-sm leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* PRICING */}
        <section id="pricing" className="mt-24 md:mt-32">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-slate-400 text-xs font-bold tracking-widest uppercase mb-5">
              Pricing
            </div>

            <h2 className="text-3xl md:text-4xl font-black mb-4">
              One customer saved pays for months.
            </h2>

            <p className="text-slate-500 text-base md:text-lg leading-relaxed">
              Start completely free for 7 days. Upgrade only when you see
              the value — and you will.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {/* FREE TRIAL */}
            <div className="p-8 rounded-[32px] bg-white/[0.02] border border-indigo-500/20 backdrop-blur-xl flex flex-col">
              <p className="text-xs uppercase tracking-widest text-indigo-400 font-bold mb-4">
                Free Trial
              </p>

              <div className="flex items-end gap-2 mb-1">
                <h3 className="text-4xl font-black">$0</h3>
              </div>

              <p className="text-[11px] text-slate-600 mb-6">
                7 days free · No card required
              </p>

              <ul className="space-y-3 text-sm text-slate-400 mb-8 flex-1">
                {[
                  "7 days full Pro access",
                  "All features unlocked",
                  "No credit card needed",
                  "20 analyses during trial",
                  "AI Business Copilot",
                  "VIP customer tracking",
                  "PDF export",
                ].map((f) => (
                  <PricingFeature key={f} text={f} />
                ))}
              </ul>

              <Link
                href="/login"
                className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm text-center transition-all"
              >
                Start Free Trial →
              </Link>
            </div>

            {/* STARTER */}
            <div className="p-8 rounded-[32px] bg-white/[0.03] border border-white/[0.07] backdrop-blur-xl flex flex-col">
              <p className="text-xs uppercase tracking-widest text-slate-500 font-bold mb-4">
                Starter
              </p>

              <div className="flex items-end gap-2 mb-1">
                <h3 className="text-4xl font-black">$29</h3>
                <span className="text-slate-500 mb-1">/ mo</span>
              </div>

              <p className="text-[11px] text-slate-600 mb-6">
                cancel anytime
              </p>

              <ul className="space-y-3 text-sm text-slate-400 mb-8 flex-1">
                {[
                  "30 analyses / month",
                  "Revenue forecasting",
                  "Customers about to leave — detected",
                  "At-risk customer alerts",
                  "VIP customer tracking",
                  "Money leak detection",
                  "AI Business Copilot",
                  "Instant leaving-customer alerts",
                  "Weekly AI email digest",
                  "PDF export",
                  "Email support",
                ].map((f) => (
                  <PricingFeature key={f} text={f} />
                ))}
              </ul>

              <button
                onClick={handlePricingClick}
                className="w-full py-3 rounded-2xl bg-white text-black font-black text-sm hover:bg-slate-100 transition-all flex items-center justify-center gap-2"
              >
                Get Starter
                <ArrowUpRight size={14} />
              </button>
            </div>

            {/* PRO */}
            <div className="p-8 rounded-[32px] bg-gradient-to-br from-indigo-500/15 to-violet-500/10 border border-indigo-500/25 backdrop-blur-xl flex flex-col relative overflow-hidden">
              <div className="absolute top-5 right-5">
                <span className="px-2.5 py-1 rounded-full bg-indigo-500 text-white text-[10px] font-black uppercase tracking-widest">
                  Best Value
                </span>
              </div>

              <p className="text-xs uppercase tracking-widest text-indigo-400 font-bold mb-4">
                Pro
              </p>

              <div className="flex items-end gap-2 mb-1">
                <h3 className="text-4xl font-black">$49</h3>
                <span className="text-slate-400 mb-1">/ mo</span>
              </div>

              <p className="text-[11px] text-slate-500 mb-6">
                cancel anytime
              </p>

              <ul className="space-y-3 text-sm text-slate-300 mb-8 flex-1">
                {[
                  "100 analyses / month",
                  "Shopify auto-sync (weekly)",
                  "Upload any customer or revenue CSV",
                  "Smart leaving-customer alerts",
                  "AI Business Copilot",
                  "VIP customer tracking",
                  "Money leak detection",
                  "Weekly AI email digest",
                  "PDF export",
                  "Priority AI processing",
                  "Priority support",
                ].map((f) => (
                  <PricingFeature key={f} text={f} />
                ))}
              </ul>

              <button
                onClick={handlePricingClick}
                className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm transition-all flex items-center justify-center gap-2"
              >
                Get Pro
                <ArrowRight size={14} />
              </button>
            </div>
          </div>

          <div className="mt-8 max-w-2xl mx-auto text-center p-6 rounded-2xl bg-emerald-500/5 border border-emerald-500/15">
            <p className="text-emerald-400 text-sm font-semibold">
              💡 If DataAgent X spots one customer about to leave — and you
              win them back with a simple email — that one customer could pay
              for 6 months of Pro.
            </p>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="mt-24 md:mt-32 text-center">
          <div className="max-w-4xl mx-auto rounded-[36px] border border-white/[0.08] bg-white/[0.03] backdrop-blur-xl p-10 md:p-14">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-bold tracking-widest uppercase mb-5">
              Your store is ready
            </div>

            <h2 className="text-3xl md:text-5xl font-black leading-tight mb-5">
              Every day you don't know
              <br />
              <span className="text-indigo-500">who's about to leave</span>
              {" "}—
              <br />
              your competitor might win them back.
            </h2>

            <p className="text-slate-400 text-base md:text-lg max-w-2xl mx-auto leading-relaxed mb-8">
              Try DataAgent X free for 7 days. Full access to everything. No
              credit card. See your store in a completely different way.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href={primaryHref}
                className="px-8 py-4 bg-white text-black rounded-2xl font-black hover:bg-slate-200 transition-all flex items-center gap-3"
              >
                {isLoggedIn ? "Go To Dashboard" : "Try Free for 7 Days"}
                <ArrowRight size={18} />
              </Link>

              <a
                href="#pricing"
                className="px-8 py-4 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-all font-semibold flex items-center gap-3"
              >
                View Pricing
              </a>
            </div>

            <p className="mt-5 text-xs text-slate-600">
              7-day free trial · No credit card · Cancel anytime
            </p>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="px-6 md:px-8 pb-10 text-center text-xs text-slate-600">
        © {new Date().getFullYear()} DataAgent X · Built for store owners ·{" "}

        <Link
          href="/privacy"
          className="hover:text-slate-400 transition-colors"
        >
          Privacy
        </Link>

        {" · "}

        <Link
          href="/terms"
          className="hover:text-slate-400 transition-colors"
        >
          Terms
        </Link>

        {" · "}

        <Link
          href="/press"
          className="hover:text-slate-400 transition-colors"
        >
          Press
        </Link>

        {" · "}

        <Link
          href="/contact"
          className="hover:text-slate-400 transition-colors"
        >
          Contact
        </Link>

        {" · "}

        <Link
          href="/affiliates"
          className="hover:text-slate-400 transition-colors"
        >
          Affiliate Program
        </Link>
      </footer>
    </div>
  );
}
