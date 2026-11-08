"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  Sparkles,
  ArrowRight,
  LayoutDashboard,
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  Users,
  UserMinus,
  BarChart3,
  Store,
  Crown,
  PlayCircle,
  CheckCircle2,
  ArrowUpRight,
  AlertTriangle,
  Cpu,
  FileText,
  Lightbulb,
  ListChecks,
  MessageSquare,
  Search,
  Upload,
  Wallet,
  Wand2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import UpgradeModal from "@/components/UpgradeModal";
import ProvenanceTag from "@/components/ui/ProvenanceTag";

function PricingFeature({ text }: { text: string }) {
  return (
    <li className="flex items-start gap-2">
      <CheckCircle2
        size={14}
        className="text-emerald-400 flex-shrink-0 mt-0.5"
        aria-hidden="true"
      />
      <span>{text}</span>
    </li>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-4 py-1.5 text-xs font-semibold text-indigo-300 mb-5">
      {children}
    </p>
  );
}

// ─────────────────────────────────────────────
// EXAMPLE BRIEFING — a labeled illustration, not real data
// ─────────────────────────────────────────────
function ExampleBriefing({ href }: { href: string }) {
  return (
    <div className="ai-panel mx-auto max-w-5xl overflow-hidden rounded-[24px] text-left">
      {/* top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3 sm:px-7">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-violet-300" aria-hidden="true" />
          <span className="text-sm font-semibold text-white">Your AI briefing</span>
        </div>
        <div className="flex items-center gap-2">
          <ProvenanceTag kind="sample" />
          <span className="text-xs text-slate-500">Example store, not real data</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="p-5 sm:p-7">
          <div className="flex items-center gap-2">
            <ProvenanceTag kind="ai" />
          </div>
          <p className="mt-3 max-w-[60ch] text-lg leading-relaxed text-slate-100">
            Revenue is expected to keep climbing over the next week, but a group of repeat buyers
            has gone quiet. Winning them back is the biggest lever you have right now.
          </p>

          <p className="mb-2 mt-7 text-sm font-semibold text-slate-200">What stands out</p>
          <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.07] bg-[#0E1424]">
            <li className="flex gap-3 border-l-2 border-red-500/70 p-4">
              <UserMinus size={16} className="mt-0.5 shrink-0 text-red-300" aria-hidden="true" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-white">4 customers are newly flagged as at risk</p>
                  <ProvenanceTag kind="model" />
                </div>
                <p className="mt-1 text-xs text-slate-500">Churn model output, compared with the previous report</p>
              </div>
            </li>
            <li className="flex gap-3 border-l-2 border-amber-400/70 p-4">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-white">Revenue concentration risk</p>
                  <ProvenanceTag kind="rule" />
                </div>
                <p className="mt-1 text-sm text-slate-300">
                  A small group of customers accounts for a notable share of identified revenue.
                </p>
              </div>
            </li>
            <li className="flex gap-3 border-l-2 border-emerald-400/70 p-4">
              <TrendingUp size={16} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-white">Revenue forecast: +6% projected</p>
                  <ProvenanceTag kind="model" />
                </div>
                <p className="mt-1 text-xs text-slate-500">Forecasting model</p>
              </div>
            </li>
          </ul>
        </div>

        <div className="border-t border-white/[0.07] bg-black/20 p-5 sm:p-7 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-200">Figures behind it</p>
            <ProvenanceTag kind="model" />
          </div>
          <dl className="mt-3 divide-y divide-white/[0.06]">
            {[
              { k: "Customer health", v: "78.4%", c: "text-emerald-300" },
              { k: "High-risk customers", v: "12", c: "text-amber-300" },
              { k: "Revenue forecast", v: "+6%", c: "text-emerald-300" },
              { k: "Repeat rate", v: "31.2%", c: "text-slate-100" },
            ].map((row) => (
              <div key={row.k} className="flex items-baseline justify-between gap-3 py-2.5">
                <dt className="text-sm text-slate-400">{row.k}</dt>
                <dd className={`text-lg font-extrabold tabular-nums ${row.c}`}>{row.v}</dd>
              </div>
            ))}
          </dl>

          <p className="mb-2 mt-6 text-xs font-semibold text-slate-400">Questions you can ask the Copilot</p>
          <div className="flex flex-col gap-2">
            {[
              "Which customers are at risk of churning?",
              "Where am I losing the most money?",
              "What is my revenue forecast for next week?",
            ].map((q) => (
              <Link
                key={q}
                href={href}
                className="inline-flex items-start gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-200 transition-colors hover:border-violet-400/30 hover:bg-violet-500/10"
              >
                <Wand2 size={11} className="mt-0.5 shrink-0 text-violet-300" aria-hidden="true" />
                {q}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const router = useRouter();
  const reduce = useReducedMotion();

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [userId, setUserId] = useState("");

  useEffect(() => {
    let active = true;

    // ReferralCapture in the root layout validates referral codes and persists
    // them (including the OAuth callback cookie). Avoid storing an unvalidated
    // duplicate value here.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (session) {
        setIsLoggedIn(true);
        setUserId(session.user.id);
        if (event === "SIGNED_IN") {
          router.push("/dashboard");
        }
      } else {
        setIsLoggedIn(false);
        setUserId("");
        setShowUpgrade(false);
      }
    });

    const checkSession = async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error) throw error;
        if (!active) return;

        setIsLoggedIn(Boolean(session));
        setUserId(session?.user.id || "");
      } catch (error) {
        console.warn("Unable to check the current session:", error);
        if (!active) return;
        setIsLoggedIn(false);
        setUserId("");
      } finally {
        if (active) setCheckingAuth(false);
      }
    };

    void checkSession();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  const handlePricingClick = () => {
    if (!isLoggedIn) {
      router.push("/login");
      return;
    }

    setShowUpgrade(true);
  };

  const primaryHref = isLoggedIn ? "/dashboard" : "/login";
  const rise = (delay: number) => ({
    initial: { opacity: 0, y: reduce ? 0 : 16 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: reduce ? 0 : delay },
  });

  return (
    <div className="min-h-screen bg-[#070B14] text-white overflow-hidden">
      {showUpgrade && (
        <UpgradeModal
          onClose={() => setShowUpgrade(false)}
          userId={userId}
        />
      )}

      <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="fixed bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-600/8 blur-[120px] rounded-full pointer-events-none" />

      {/* NAV */}
      <nav aria-label="Primary navigation" className="flex items-center justify-between px-6 md:px-8 py-6 max-w-7xl mx-auto relative z-20">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Sparkles size={20} aria-hidden="true" />
          </div>

          <p className="font-display text-xl md:text-2xl font-bold tracking-tight">
            DataAgent <span className="text-indigo-400">X</span>
          </p>
        </div>

        {!checkingAuth && (
          <Link
            href={primaryHref}
            className="px-4 md:px-5 py-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-sm font-semibold hover:bg-white/[0.06] transition-colors flex items-center gap-2"
          >
            {isLoggedIn ? (
              <>
                <LayoutDashboard size={16} aria-hidden="true" />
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
          <motion.p
            {...rise(0)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-violet-300 text-xs font-semibold mb-7"
          >
            <Sparkles size={14} aria-hidden="true" />
            AI-powered customer and revenue intelligence
          </motion.p>

          <motion.h1
            {...rise(0.06)}
            className="font-display text-5xl md:text-7xl font-bold tracking-tight leading-[1] mb-6"
          >
            An AI analyst that spots
            <br />
            <span className="text-indigo-400">customers about to leave</span>
            <br />
            before they disappear.
          </motion.h1>

          <motion.p
            {...rise(0.12)}
            className="text-lg md:text-xl text-slate-300 max-w-3xl mx-auto leading-relaxed mb-4"
          >
            DataAgent X analyzes your customer and order data to surface
            elevated churn risk, potential revenue leaks, and practical next
            steps — explained in plain English. No data team needed.
          </motion.p>

          <p className="text-sm text-slate-500 mb-10">
            Works with Shopify exports, ecommerce CSVs, and customer
            transaction data.
          </p>

          <motion.div
            {...rise(0.18)}
            className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            <Link
              href={primaryHref}
              className="px-8 md:px-10 py-4 md:py-5 bg-white text-black rounded-xl font-bold text-base md:text-lg flex items-center gap-3 hover:bg-slate-200 transition-colors shadow-lg shadow-white/10"
            >
              {isLoggedIn ? "Go To Dashboard" : "Try Free for 7 Days"}
              <ArrowRight size={20} aria-hidden="true" />
            </Link>

            <a
              href="#video"
              className="px-8 md:px-10 py-4 md:py-5 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-colors text-base md:text-lg font-semibold flex items-center gap-3"
            >
              <PlayCircle size={20} aria-hidden="true" />
              Watch Demo
            </a>
          </motion.div>

          <p className="mt-5 text-xs text-slate-500">
            7-day free trial · No credit card required · Cancel anytime
          </p>
        </section>

        {/* EXAMPLE BRIEFING */}
        <section className="mt-16 md:mt-20" aria-label="Example AI briefing">
          <ExampleBriefing href={primaryHref} />
          <p className="mt-4 text-center text-xs text-slate-500">
            An illustration of what a briefing looks like. Your own report is built from your store data.
          </p>
        </section>

        {/* HOW THE AI WORKS */}
        <section className="mt-24 md:mt-32">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <SectionLabel>How the intelligence works</SectionLabel>
            <h2 className="font-display text-3xl md:text-4xl font-bold leading-tight mb-4">
              Three layers, each one labeled.
            </h2>
            <p className="text-slate-400 text-base leading-relaxed">
              Every number and finding in DataAgent X says where it came from,
              so you always know what a model predicted, what a rule detected,
              and what AI wrote.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5 max-w-5xl mx-auto">
            {[
              {
                kind: "model" as const,
                icon: <Cpu className="text-cyan-300" size={22} aria-hidden="true" />,
                title: "Models predict",
                desc: "Machine-learning models forecast your next days of revenue, score every customer's churn risk, and rank what drives your sales.",
              },
              {
                kind: "rule" as const,
                icon: <ListChecks className="text-amber-300" size={22} aria-hidden="true" />,
                title: "Rules detect",
                desc: "Fixed checks flag silent revenue drains like discount overuse, weak repeat rates, and revenue concentration.",
              },
              {
                kind: "ai" as const,
                icon: <Sparkles className="text-violet-300" size={22} aria-hidden="true" />,
                title: "AI explains",
                desc: "A language model writes your executive summary and answers your questions in plain English, using your report's data.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-white/[0.07] bg-[#0E1424] p-6"
              >
                <div className="mb-4 flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.04] border border-white/[0.06]">
                    {item.icon}
                  </span>
                  <ProvenanceTag kind={item.kind} />
                </div>
                <h3 className="font-display text-xl font-bold text-white mb-2">{item.title}</h3>
                <p className="text-sm leading-relaxed text-slate-400">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* VIDEO */}
        <section id="video" className="mt-24 md:mt-32">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <SectionLabel>
              <PlayCircle size={14} aria-hidden="true" />
              See it in action
            </SectionLabel>

            <h2 className="font-display text-4xl md:text-5xl font-bold leading-tight mb-4">
              Watch DataAgent X
              <br />
              <span className="text-indigo-400">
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
              className="relative rounded-[24px] overflow-hidden border border-white/[0.08] shadow-2xl shadow-indigo-500/10"
              style={{ paddingBottom: "56.25%", height: 0 }}
            >
              <iframe
                src="https://www.youtube.com/embed/yTrNttTJVxo?rel=0&modestbranding=1&color=white"
                title="DataAgent X Demo"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                loading="lazy"
                className="absolute top-0 left-0 w-full h-full"
              />
            </div>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href={primaryHref}
                className="px-8 py-4 bg-white text-black rounded-xl font-bold hover:bg-slate-200 transition-colors flex items-center gap-3"
              >
                Try Free for 7 Days
                <ArrowRight size={18} aria-hidden="true" />
              </Link>

              <a
                href="#pricing"
                className="px-8 py-4 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-colors font-semibold"
              >
                View Pricing
              </a>
            </div>
          </div>
        </section>

        {/* PAIN POINT */}
        <section className="mt-24 md:mt-32">
          <div className="max-w-4xl mx-auto rounded-[28px] bg-red-500/5 border border-red-500/15 p-8 md:p-14 text-center">
            <p className="text-red-300 text-xs font-semibold mb-4">
              The problem every store has
            </p>

            <h2 className="font-display text-3xl md:text-4xl font-bold mb-6 leading-tight">
              Your store is losing customers
              <br />
              <span className="text-red-300">
                and you have no idea it&apos;s happening.
              </span>
            </h2>

            <p className="text-slate-400 text-base md:text-lg leading-relaxed max-w-2xl mx-auto">
              When repeat buyers quietly stop ordering, the impact can build
              before it becomes obvious in a store&apos;s top-line revenue. Customer
              and order signals can help you investigate that change earlier.
            </p>

            <div className="mt-8 grid md:grid-cols-3 gap-4 text-left">
              {[
                {
                  icon: <UserMinus size={20} className="text-red-300" aria-hidden="true" />,
                  title: "They leave silently",
                  desc: "No email. No complaint. They just stop buying one day.",
                },
                {
                  icon: <TrendingDown size={20} className="text-red-300" aria-hidden="true" />,
                  title: "Revenue drops slowly",
                  desc: "The change may only become clear after order activity has already slowed.",
                },
                {
                  icon: <Wallet size={20} className="text-red-300" aria-hidden="true" />,
                  title: "You spend on ads instead",
                  desc: "You may be spending to replace buyers who could have returned with the right follow-up.",
                },
              ].map((item, i) => (
                <div
                  key={i}
                  className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.06]"
                >
                  <span className="mb-3 block">{item.icon}</span>
                  <h3 className="font-bold text-white mb-2">
                    {item.title}
                  </h3>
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
            <SectionLabel>How it works</SectionLabel>

            <h2 className="font-display text-4xl md:text-5xl font-bold leading-tight mb-4">
              From your store data to
              <br />
              <span className="text-indigo-400">
                clear answers in minutes.
              </span>
            </h2>

            <p className="text-slate-400 text-base leading-relaxed">
              No complex setup. Upload a CSV or connect an eligible Shopify
              store, then explore the findings in your report.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto relative">
            <div className="hidden md:block absolute top-12 left-[33%] right-[33%] h-px bg-gradient-to-r from-indigo-500/30 via-indigo-500/60 to-indigo-500/30" />

            {[
              {
                step: "01",
                icon: <Upload size={26} className="text-indigo-300" aria-hidden="true" />,
                title: "Upload Your Store Data",
                desc: "Upload customer, order, or revenue data as a CSV — or connect Shopify for automatic syncing on Pro.",
                detail:
                  "Supports: Shopify exports, ecommerce CSVs, customer transaction data, and direct Shopify integration.",
                color: "from-indigo-500/15 to-indigo-500/[0.03]",
                border: "border-indigo-500/20",
              },
              {
                step: "02",
                icon: <Cpu size={26} className="text-cyan-300" aria-hidden="true" />,
                title: "AI Scans Everything",
                desc: "Our AI reads every order, every customer, every pattern — and flags what needs your attention.",
                detail:
                  "Machine learning models + GPT-4o insights — all running on your real data",
                color: "from-cyan-500/15 to-cyan-500/[0.03]",
                border: "border-cyan-500/20",
              },
              {
                step: "03",
                icon: <BarChart3 size={26} className="text-emerald-300" aria-hidden="true" />,
                title: "Get Clear Answers",
                desc: "Review customers flagged for churn risk, revenue-risk signals, and practical next steps.",
                detail:
                  "Plain English report — no jargon, no confusing charts, just actions",
                color: "from-emerald-500/15 to-emerald-500/[0.03]",
                border: "border-emerald-500/20",
              },
            ].map((item) => (
              <div
                key={item.step}
                className={`relative p-8 rounded-[24px] bg-gradient-to-b ${item.color} border ${item.border}`}
              >
                <div className="flex items-center justify-between mb-6">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/[0.05] border border-white/[0.07]">
                    {item.icon}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    Step {item.step}
                  </span>
                </div>

                <h3 className="font-display text-xl font-bold text-white mb-3">
                  {item.title}
                </h3>

                <p className="text-slate-400 text-sm leading-relaxed mb-4">
                  {item.desc}
                </p>

                <p className="text-xs text-slate-500 border-t border-white/5 pt-4">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-16 max-w-4xl mx-auto grid md:grid-cols-2 gap-4">
            {[
              {
                icon: <AlertTriangle size={20} className="text-red-300" aria-hidden="true" />,
                title: "Customers About to Leave",
                desc: "Every customer gets a risk score. See who's about to disappear before they do.",
              },
              {
                icon: <TrendingUp size={20} className="text-emerald-300" aria-hidden="true" />,
                title: "Revenue Forecast",
                desc: "Know what your next 7 days and next month will look like — before it happens.",
              },
              {
                icon: <Crown size={20} className="text-amber-300" aria-hidden="true" />,
                title: "Your Most Valuable Customers",
                desc: "See top buyers ranked using customer spending and order activity.",
              },
              {
                icon: <Search size={20} className="text-amber-300" aria-hidden="true" />,
                title: "Where Money Is Leaking",
                desc: "Review rule-detected signals such as weak repeat purchasing and revenue concentration risk.",
              },
              {
                icon: <MessageSquare size={20} className="text-violet-300" aria-hidden="true" />,
                title: "Ask Anything About Your Store",
                desc: "Ask questions in plain English and get answers grounded in your report context.",
              },
              {
                icon: <FileText size={20} className="text-indigo-300" aria-hidden="true" />,
                title: "Download Full Report as PDF",
                desc: "One click to get a beautiful professional report you can share with anyone.",
              },
            ].map((item, i) => (
              <div
                key={i}
                className="flex items-start gap-4 p-5 rounded-2xl bg-white/[0.02] border border-white/[0.05] hover:border-white/[0.12] transition-colors"
              >
                <span className="flex-shrink-0 mt-0.5">{item.icon}</span>

                <div>
                  <h3 className="font-bold text-white text-sm mb-1">
                    {item.title}
                  </h3>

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
            <SectionLabel>Core features</SectionLabel>

            <h2 className="font-display text-3xl md:text-4xl font-bold mb-4">
              Built for store owners who want answers, not more charts.
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                icon: <TrendingUp className="text-cyan-300" size={24} aria-hidden="true" />,
                title: "Revenue Forecasting",
                desc: "See your next 7 days of revenue with confidence ranges. Plan your week before it starts.",
              },
              {
                icon: <Users className="text-red-300" size={24} aria-hidden="true" />,
                title: "Customers About to Leave",
                desc: "The churn model flags high-risk customers and shows available inactivity details and risk scores.",
              },
              {
                icon: <ShieldAlert className="text-amber-300" size={24} aria-hidden="true" />,
                title: "Money Leak Detection",
                desc: "Review rule-detected signals such as weak repeat purchasing and revenue concentration risk.",
              },
              {
                icon: <Crown className="text-amber-300" size={24} aria-hidden="true" />,
                title: "VIP Customer Tracking",
                desc: "See top buyers ranked using customer spend and order activity from your report.",
              },
              {
                icon: <Sparkles className="text-violet-300" size={24} aria-hidden="true" />,
                title: "AI Business Copilot",
                desc: "Ask questions in plain English and get answers grounded in the selected report context.",
              },
              {
                icon: <Store className="text-emerald-300" size={24} aria-hidden="true" />,
                title: "Shopify Auto-Sync",
                desc: "Connect an eligible Pro Shopify store for automatic weekly syncing.",
              },
            ].map((item, i) => (
              <div
                key={i}
                className="p-8 rounded-[24px] bg-[#0E1424] border border-white/[0.07] hover:border-indigo-500/30 transition-colors duration-300"
              >
                <div className="w-14 h-14 rounded-xl bg-white/[0.04] flex items-center justify-center mb-6 border border-white/[0.05]">
                  {item.icon}
                </div>

                <h3 className="font-display text-xl font-bold mb-3 text-white">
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
            <SectionLabel>Pricing</SectionLabel>

            <h2 className="font-display text-3xl md:text-4xl font-bold mb-4">
              One customer saved pays for months.
            </h2>

            <p className="text-slate-400 text-base md:text-lg leading-relaxed">
              Start completely free for 7 days. Upgrade only when you see
              the value — and you will.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {/* FREE TRIAL */}
            <div className="p-8 rounded-[24px] bg-white/[0.02] border border-indigo-500/20 flex flex-col">
              <p className="text-xs text-indigo-300 font-semibold mb-4">
                Free Trial
              </p>

              <div className="flex items-end gap-2 mb-1">
                <p className="text-4xl font-extrabold">$0</p>
              </div>

              <p className="text-xs text-slate-500 mb-6">
                7 days free · No card required
              </p>

              <ul className="space-y-3 text-sm text-slate-400 mb-8 flex-1">
                {[
                  "7 days of Pro-level CSV analysis access",
                  "20 analyses during the trial",
                  "AI Business Copilot",
                  "VIP customer tracking",
                  "Money Leak detection",
                  "PDF export",
                  "No credit card required",
                ].map((f) => (
                  <PricingFeature key={f} text={f} />
                ))}
              </ul>

              <Link
                href={primaryHref}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm text-center transition-colors"
              >
                {isLoggedIn ? "Go to dashboard →" : "Start Free Trial →"}
              </Link>
            </div>

            {/* STARTER */}
            <div className="p-8 rounded-[24px] bg-[#0E1424] border border-white/[0.08] flex flex-col">
              <p className="text-xs text-slate-400 font-semibold mb-4">
                Starter
              </p>

              <div className="flex items-end gap-2 mb-1">
                <p className="text-4xl font-extrabold">$29</p>
                <span className="text-slate-500 mb-1">/ mo</span>
              </div>

              <p className="text-xs text-slate-500 mb-6">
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
                type="button"
                onClick={handlePricingClick}
                className="w-full py-3 rounded-xl bg-white text-black font-bold text-sm hover:bg-slate-100 transition-colors flex items-center justify-center gap-2"
              >
                Get Starter
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </div>

            {/* PRO */}
            <div className="p-8 rounded-[24px] bg-gradient-to-br from-indigo-500/15 to-violet-500/10 border border-indigo-500/25 flex flex-col relative overflow-hidden">
              <div className="absolute top-5 right-5">
                <span className="px-2.5 py-1 rounded-full bg-indigo-500 text-white text-[11px] font-bold">
                  Best Value
                </span>
              </div>

              <p className="text-xs text-indigo-300 font-semibold mb-4">
                Pro
              </p>

              <div className="flex items-end gap-2 mb-1">
                <p className="text-4xl font-extrabold">$49</p>
                <span className="text-slate-400 mb-1">/ mo</span>
              </div>

              <p className="text-xs text-slate-400 mb-6">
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
                ].map((f) => (
                  <PricingFeature key={f} text={f} />
                ))}
              </ul>

              <button
                type="button"
                onClick={handlePricingClick}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2"
              >
                Get Pro
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-8 max-w-2xl mx-auto flex items-start gap-3 p-6 rounded-2xl bg-emerald-500/5 border border-emerald-500/15">
            <Lightbulb size={18} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
            <p className="text-emerald-300 text-sm font-semibold">
              If DataAgent X spots one customer about to leave — and you
              win them back with a simple email — that one customer could pay
              for 6 months of Pro.
            </p>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="mt-24 md:mt-32 text-center">
          <div className="max-w-4xl mx-auto rounded-[28px] border border-white/[0.08] bg-[#0E1424] p-8 md:p-14">
            <SectionLabel>Your store is ready</SectionLabel>

            <h2 className="font-display text-3xl md:text-5xl font-bold leading-tight mb-5">
              Every day you don&apos;t know
              <br />
              <span className="text-indigo-400">who&apos;s about to leave</span>
              {" "}—
              <br />
              your competitor might win them back.
            </h2>

            <p className="text-slate-400 text-base md:text-lg max-w-2xl mx-auto leading-relaxed mb-8">
              Try DataAgent X free for 7 days with core Pro features for CSV
              analysis. No credit card required. See your store data more clearly.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href={primaryHref}
                className="px-8 py-4 bg-white text-black rounded-xl font-bold hover:bg-slate-200 transition-colors flex items-center gap-3"
              >
                {isLoggedIn ? "Go To Dashboard" : "Try Free for 7 Days"}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>

              <a
                href="#pricing"
                className="px-8 py-4 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-colors font-semibold flex items-center gap-3"
              >
                View Pricing
              </a>
            </div>

            <p className="mt-5 text-xs text-slate-500">
              7-day free trial · No credit card · Cancel anytime
            </p>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="px-6 md:px-8 pb-10 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} DataAgent X · Built for store owners ·{" "}

        <Link
          href="/privacy"
          className="hover:text-slate-300 transition-colors"
        >
          Privacy
        </Link>

        {" · "}

        <Link
          href="/terms"
          className="hover:text-slate-300 transition-colors"
        >
          Terms
        </Link>

        {" · "}

        <Link
          href="/press"
          className="hover:text-slate-300 transition-colors"
        >
          Press
        </Link>

        {" · "}

        <Link
          href="/contact"
          className="hover:text-slate-300 transition-colors"
        >
          Contact
        </Link>

        {" · "}

        <Link
          href="/affiliates"
          className="hover:text-slate-300 transition-colors"
        >
          Affiliate Program
        </Link>
      </footer>
    </div>
  );
}