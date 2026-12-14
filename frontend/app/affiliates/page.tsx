import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  LineChart,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  Zap,
} from "lucide-react";

export const metadata: Metadata = {
  title: "DataAgent X Partner & Affiliate Program",
  description:
    "Join the DataAgent X partner program and earn 30% recurring commission for 12 months on referred subscriptions.",
};

function ProgramCheck({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <CheckCircle2
        size={17}
        className="text-emerald-400 flex-shrink-0 mt-0.5"
      />
      <span className="text-slate-300 text-sm leading-relaxed">{children}</span>
    </li>
  );
}

function InfoCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="p-7 rounded-[28px] bg-white/[0.03] border border-white/[0.06] hover:border-indigo-500/25 transition-all duration-300">
      <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/15 flex items-center justify-center mb-5">
        {icon}
      </div>
      <h3 className="text-lg font-black text-white mb-2">{title}</h3>
      <p className="text-sm text-slate-400 leading-relaxed">{description}</p>
    </div>
  );
}

export default function AffiliatesPage() {
  return (
    <div className="min-h-screen bg-[#050507] text-white overflow-hidden">
      <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="fixed top-[35%] right-[-15%] w-[35%] h-[35%] bg-purple-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="fixed bottom-[-10%] left-[20%] w-[35%] h-[35%] bg-emerald-600/5 blur-[120px] rounded-full pointer-events-none" />

      <nav className="max-w-7xl mx-auto px-6 md:px-8 py-6 relative z-20">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Sparkles size={20} />
            </div>
            <div>
              <div className="text-xl font-black tracking-tight">
                DATAAGENT <span className="text-indigo-500">X</span>
              </div>
              <div className="text-[10px] text-slate-600 uppercase tracking-[0.2em] font-bold">
                Partner Program
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              href="/partner"
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white transition-all"
            >
              Partner Portal
            </Link>
            <Link
              href="/"
              className="px-4 py-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] text-sm font-semibold text-slate-300 hover:bg-white/[0.06] hover:text-white transition-all"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-6 md:px-8 relative z-10">
        <section className="pt-12 md:pt-20 pb-20 md:pb-28">
          <div className="max-w-5xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-black tracking-widest uppercase mb-7">
              <Zap size={14} />
              DataAgent X Partner Program
            </div>

            <h1 className="text-5xl md:text-7xl font-black tracking-tight leading-[0.95] mb-7">
              Help ecommerce brands
              <br />
              <span className="text-indigo-500">see what others miss.</span>
            </h1>

            <p className="text-lg md:text-xl text-slate-400 max-w-3xl mx-auto leading-relaxed">
              Recommend DataAgent X to Shopify, ecommerce, and D2C businesses
              that need clearer profit, churn, and revenue intelligence — and
              earn 30% recurring commission for 12 months.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-10">
              <Link
                href="/partner"
                className="px-8 md:px-10 py-4 md:py-5 bg-white text-black rounded-2xl font-black text-base md:text-lg flex items-center gap-3 hover:bg-slate-200 transition-all shadow-lg shadow-white/10"
              >
                Open Partner Portal
                <ArrowRight size={18} />
              </Link>

              <Link
                href="/#pricing"
                className="px-8 md:px-10 py-4 md:py-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-all text-base md:text-lg font-semibold flex items-center gap-3"
              >
                View DataAgent X
                <ArrowRight size={18} />
              </Link>
            </div>

            <p className="mt-5 text-xs text-slate-600">
              Direct first-party attribution with live referral tracking inside
              your Partner Dashboard.
            </p>
          </div>
        </section>

        <section className="pb-24 md:pb-32">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-emerald-400 text-xs font-black tracking-widest uppercase mb-5">
              <Wallet size={14} />
              Simple commission model
            </div>

            <h2 className="text-3xl md:text-5xl font-black mb-4">
              Earn <span className="text-indigo-500">30% recurring</span>
            </h2>

            <p className="text-slate-400 leading-relaxed">
              Earn 30% commission on eligible subscription payments for 12
              months per referred store.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            <div className="p-8 md:p-10 rounded-[32px] bg-white/[0.03] border border-white/[0.07] backdrop-blur-xl">
              <div className="flex items-center justify-between mb-6">
                <p className="text-xs uppercase tracking-widest text-slate-500 font-bold">
                  Starter
                </p>
                <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.06] text-[10px] font-black uppercase tracking-widest text-slate-400">
                  $29 / month
                </span>
              </div>

              <div className="flex items-end gap-2 mb-2">
                <h3 className="text-5xl font-black">$8.70</h3>
                <span className="text-slate-500 mb-1">/ month</span>
              </div>

              <p className="text-sm text-slate-500 mb-7">
                30% of each eligible $29 subscription payment for 12 months.
              </p>

              <ul className="space-y-3">
                <ProgramCheck>12-month recurring commission window</ProgramCheck>
                <ProgramCheck>Custom ?ref= referral link</ProgramCheck>
                <ProgramCheck>Real-time conversion &amp; payout tracking</ProgramCheck>
              </ul>
            </div>

            <div className="p-8 md:p-10 rounded-[32px] bg-gradient-to-br from-indigo-500/15 to-violet-500/10 border border-indigo-500/25 backdrop-blur-xl relative overflow-hidden">
              <div className="absolute top-5 right-5">
                <span className="px-3 py-1 rounded-full bg-indigo-500 text-white text-[10px] font-black uppercase tracking-widest">
                  Pro
                </span>
              </div>

              <div className="flex items-center justify-between mb-6 pr-16">
                <p className="text-xs uppercase tracking-widest text-indigo-400 font-bold">
                  Pro
                </p>
                <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.06] text-[10px] font-black uppercase tracking-widest text-slate-300">
                  $49 / month
                </span>
              </div>

              <div className="flex items-end gap-2 mb-2">
                <h3 className="text-5xl font-black">$14.70</h3>
                <span className="text-slate-400 mb-1">/ month</span>
              </div>

              <p className="text-sm text-slate-500 mb-7">
                30% of each eligible $49 subscription payment for 12 months.
              </p>

              <ul className="space-y-3">
                <ProgramCheck>12-month recurring commission window</ProgramCheck>
                <ProgramCheck>Custom ?ref= referral link</ProgramCheck>
                <ProgramCheck>Real-time conversion &amp; payout tracking</ProgramCheck>
              </ul>
            </div>
          </div>
        </section>

        <section className="pb-24 md:pb-32">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-indigo-400 text-xs font-black tracking-widest uppercase mb-5">
              <BarChart3 size={14} />
              Why promote DataAgent X?
            </div>

            <h2 className="text-3xl md:text-5xl font-black mb-4">
              Recommend something businesses can actually use.
            </h2>

            <p className="text-slate-400 leading-relaxed">
              DataAgent X turns ecommerce data into practical customer, profit,
              and revenue intelligence without requiring a dedicated data team.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <InfoCard
              icon={<Users size={22} className="text-indigo-400" />}
              title="Customer intelligence"
              description="Help store owners identify customers at risk, track valuable buyers, and understand retention patterns."
            />
            <InfoCard
              icon={<LineChart size={22} className="text-emerald-400" />}
              title="Revenue & profit intelligence"
              description="Help businesses uncover refund erosion, discount leakage, revenue concentration, and forecasts."
            />
            <InfoCard
              icon={<ShieldCheck size={22} className="text-amber-400" />}
              title="Actionable AI insights"
              description="Turn customer and transaction data into clear answers and practical actions through the AI Business Copilot."
            />
          </div>
        </section>

        <section className="pb-28 md:pb-36">
          <div className="max-w-4xl mx-auto text-center rounded-[36px] border border-indigo-500/20 bg-gradient-to-b from-indigo-500/10 to-white/[0.02] p-10 md:p-14">
            <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mx-auto mb-6">
              <Sparkles size={26} className="text-indigo-400" />
            </div>

            <h2 className="text-3xl md:text-5xl font-black leading-tight mb-5">
              Ready to become a
              <br />
              <span className="text-indigo-500">DataAgent X partner?</span>
            </h2>

            <p className="text-slate-400 max-w-2xl mx-auto leading-relaxed mb-8">
              Sign in to the Partner Portal, generate your referral link, and
              start introducing DataAgent X to ecommerce brands.
            </p>

            <Link
              href="/partner"
              className="inline-flex items-center gap-3 px-9 py-4 bg-white text-black rounded-2xl font-black hover:bg-slate-200 transition-all shadow-lg shadow-white/10"
            >
              Get Your Referral Link
              <ArrowRight size={18} />
            </Link>
          </div>
        </section>
      </main>

      <footer className="px-6 md:px-8 pb-10">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-600">
          <div>© {new Date().getFullYear()} DataAgent X</div>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-slate-400 transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-slate-400 transition-colors">
              Terms
            </Link>
            <Link href="/contact" className="hover:text-slate-400 transition-colors">
              Contact
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
