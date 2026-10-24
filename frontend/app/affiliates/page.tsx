import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  LineChart,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  Zap,
} from "lucide-react";

export const metadata: Metadata = {
  title: "DataAgent X Affiliate Program",
  description:
    "Join the DataAgent X affiliate program and earn 20% recurring commission on eligible subscription payments.",
};

const AFFILIATE_URL =
  "https://affiliates.lemonsqueezy.com/programs/dataagentx";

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
      {/* Ambient background */}
      <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="fixed top-[35%] right-[-15%] w-[35%] h-[35%] bg-purple-600/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="fixed bottom-[-10%] left-[20%] w-[35%] h-[35%] bg-emerald-600/5 blur-[120px] rounded-full pointer-events-none" />

      {/* NAV */}
      <nav className="max-w-7xl mx-auto px-6 md:px-8 py-6 relative z-20">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-3 group"
          >
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Sparkles size={20} />
            </div>

            <div>
              <div className="text-xl font-black tracking-tight">
                DATAAGENT <span className="text-indigo-500">X</span>
              </div>
              <div className="text-[10px] text-slate-600 uppercase tracking-[0.2em] font-bold">
                Affiliate Program
              </div>
            </div>
          </Link>

          <Link
            href="/"
            className="px-4 py-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] text-sm font-semibold text-slate-300 hover:bg-white/[0.06] hover:text-white transition-all"
          >
            Back to DataAgent X
          </Link>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-6 md:px-8 relative z-10">
        {/* HERO */}
        <section className="pt-12 md:pt-20 pb-20 md:pb-28">
          <div className="max-w-5xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-black tracking-widest uppercase mb-7">
              <Zap size={14} />
              DataAgent X Affiliate Program
            </div>

            <h1 className="text-5xl md:text-7xl font-black tracking-tight leading-[0.95] mb-7">
              Help ecommerce brands
              <br />
              <span className="text-indigo-500">see what others miss.</span>
            </h1>

            <p className="text-lg md:text-xl text-slate-400 max-w-3xl mx-auto leading-relaxed">
              Recommend DataAgent X to Shopify, ecommerce, and D2C businesses
              that need clearer customer and revenue intelligence — and earn
              recurring commission on eligible subscription payments.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-10">
              <a
                href={AFFILIATE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-8 md:px-10 py-4 md:py-5 bg-white text-black rounded-2xl font-black text-base md:text-lg flex items-center gap-3 hover:bg-slate-200 transition-all shadow-lg shadow-white/10"
              >
                Become an Affiliate
                <ExternalLink size={18} />
              </a>

              <Link
                href="/#pricing"
                className="px-8 md:px-10 py-4 md:py-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.06] transition-all text-base md:text-lg font-semibold flex items-center gap-3"
              >
                View DataAgent X
                <ArrowRight size={18} />
              </Link>
            </div>

            <p className="mt-5 text-xs text-slate-600">
              Powered by Lemon Squeezy affiliate tracking and payouts.
            </p>
          </div>
        </section>

        {/* COMMISSION */}
        <section className="pb-24 md:pb-32">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-emerald-400 text-xs font-black tracking-widest uppercase mb-5">
              <Wallet size={14} />
              Simple commission model
            </div>

            <h2 className="text-3xl md:text-5xl font-black mb-4">
              Earn <span className="text-indigo-500">20% recurring</span>
            </h2>

            <p className="text-slate-400 leading-relaxed">
              Earn 20% commission on eligible subscription payments generated
              through your affiliate referrals.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            {/* STARTER */}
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
                <h3 className="text-5xl font-black">$5.80</h3>
                <span className="text-slate-500 mb-1">commission</span>
              </div>

              <p className="text-sm text-slate-500 mb-7">
                20% of each eligible $29 subscription payment.
              </p>

              <ul className="space-y-3">
                <ProgramCheck>Recurring subscription commissions enabled</ProgramCheck>
                <ProgramCheck>Unique affiliate referral link</ProgramCheck>
                <ProgramCheck>Tracked referrals through Lemon Squeezy</ProgramCheck>
              </ul>
            </div>

            {/* PRO */}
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
                <h3 className="text-5xl font-black">$9.80</h3>
                <span className="text-slate-400 mb-1">commission</span>
              </div>

              <p className="text-sm text-slate-500 mb-7">
                20% of each eligible $49 subscription payment.
              </p>

              <ul className="space-y-3">
                <ProgramCheck>Recurring subscription commissions enabled</ProgramCheck>
                <ProgramCheck>Unique affiliate referral link</ProgramCheck>
                <ProgramCheck>Tracked referrals through Lemon Squeezy</ProgramCheck>
              </ul>
            </div>
          </div>

          <p className="text-center text-xs text-slate-600 max-w-2xl mx-auto mt-6">
            Commissions are subject to eligible subscription payments and the
            applicable Lemon Squeezy affiliate program terms.
          </p>
        </section>

        {/* WHY PROMOTE */}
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
              DataAgent X turns ecommerce data into practical customer and
              revenue insights without requiring a dedicated data team.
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
              title="Revenue intelligence"
              description="Help businesses understand revenue trends, forecasts, concentration, and potential revenue leaks."
            />

            <InfoCard
              icon={<ShieldCheck size={22} className="text-amber-400" />}
              title="Actionable AI insights"
              description="Turn customer and transaction data into clear answers and practical actions through the AI Business Copilot."
            />
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section className="pb-24 md:pb-32">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-slate-400 text-xs font-black tracking-widest uppercase mb-5">
              How it works
            </div>

            <h2 className="text-3xl md:text-5xl font-black mb-4">
              From recommendation to commission.
            </h2>
          </div>

          <div className="grid md:grid-cols-4 gap-5 max-w-6xl mx-auto">
            {[
              {
                number: "01",
                title: "Join",
                description:
                  "Create your affiliate account through Lemon Squeezy and apply to the DataAgent X program.",
              },
              {
                number: "02",
                title: "Get your link",
                description:
                  "Once approved, Lemon Squeezy provides your unique DataAgent X referral link.",
              },
              {
                number: "03",
                title: "Promote",
                description:
                  "Share DataAgent X with relevant ecommerce businesses through your channels.",
              },
              {
                number: "04",
                title: "Earn",
                description:
                  "Eligible referred subscription payments generate recurring affiliate commissions.",
              },
            ].map((step) => (
              <div
                key={step.number}
                className="p-7 rounded-[28px] bg-white/[0.03] border border-white/[0.06]"
              >
                <span className="text-[10px] font-black tracking-[0.2em] text-indigo-400">
                  STEP {step.number}
                </span>

                <h3 className="text-xl font-black mt-4 mb-3 text-white">
                  {step.title}
                </h3>

                <p className="text-sm text-slate-500 leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* WHO WE WANT */}
        <section className="pb-24 md:pb-32">
          <div className="max-w-5xl mx-auto rounded-[36px] bg-white/[0.025] border border-white/[0.07] p-8 md:p-12">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-xs font-black tracking-widest uppercase mb-5">
                Who we&apos;re looking for
              </div>

              <h2 className="text-3xl md:text-4xl font-black mb-5">
                Built for people already working with ecommerce businesses.
              </h2>

              <p className="text-slate-400 leading-relaxed mb-8">
                We&apos;re especially interested in partners who already have
                relationships with Shopify, ecommerce, or D2C businesses.
              </p>

              <div className="grid sm:grid-cols-2 gap-3">
                {[
                  "Shopify agencies",
                  "Ecommerce consultants",
                  "D2C marketers",
                  "Freelancers",
                  "Creators & educators",
                  "SaaS & AI content creators",
                ].map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-3 p-4 rounded-2xl bg-white/[0.025] border border-white/[0.05]"
                  >
                    <CheckCircle2
                      size={16}
                      className="text-emerald-400 flex-shrink-0"
                    />
                    <span className="text-sm text-slate-300">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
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
              Join through Lemon Squeezy, get your referral link, and start
              introducing DataAgent X to ecommerce businesses that can benefit
              from better customer and revenue intelligence.
            </p>

            <a
              href={AFFILIATE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-3 px-9 py-4 bg-white text-black rounded-2xl font-black hover:bg-slate-200 transition-all shadow-lg shadow-white/10"
            >
              Become an Affiliate
              <ExternalLink size={18} />
            </a>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="px-6 md:px-8 pb-10">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-600">
          <div>© {new Date().getFullYear()} DataAgent X</div>

          <div className="flex items-center gap-4">
            <Link
              href="/privacy"
              className="hover:text-slate-400 transition-colors"
            >
              Privacy
            </Link>

            <Link
              href="/terms"
              className="hover:text-slate-400 transition-colors"
            >
              Terms
            </Link>

            <Link
              href="/contact"
              className="hover:text-slate-400 transition-colors"
            >
              Contact
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
