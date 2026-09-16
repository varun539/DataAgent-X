"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleDollarSign,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";

import { supabase } from "@/lib/supabase";


// ============================================================
// TYPES
// ============================================================

interface Partner {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  referral_code: string;
  commission_percentage: number;
  commission_duration_months: number;
  status: string;
  created_at: string;
  updated_at: string;
}

interface Referral {
  id: string;
  partner_id: string;
  referred_user_id: string;
  referral_code: string;
  first_touch_at: string;
  converted_at?: string | null;
  commission_eligible_until?: string | null;
  status: string;
  created_at: string;
  updated_at?: string;
}

interface Commission {
  id: string;
  partner_id: string;
  referred_user_id: string;
  referral_id: string;
  subscription_id?: string | null;
  payment_id?: string | null;
  provider_event_id?: string | null;
  amount: number;
  commission_percentage: number;
  currency: string;
  status: string;
  earned_at: string;
  reversed_at?: string | null;
  created_at: string;
}


// ============================================================
// HELPERS
// ============================================================

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app";


function formatDate(value?: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}


function formatMoney(
  amount: number,
  currency = "USD",
) {
  const numericAmount = Number(amount || 0);

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(numericAmount);
}


function statusLabel(status?: string) {
  if (!status) return "Unknown";

  return status
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}


// ============================================================
// DESIGN ATOMS
// ============================================================

function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`
        relative bg-[#0d0d14]
        border border-white/[0.06]
        rounded-2xl p-6 overflow-hidden
        transition-all duration-300
        hover:border-white/[0.10]
        hover:shadow-xl hover:shadow-black/30
        ${className}
      `}
    >
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      {children}
    </div>
  );
}


function Badge({
  children,
  color = "indigo",
}: {
  children: React.ReactNode;
  color?: "indigo" | "emerald" | "amber" | "red" | "slate";
}) {
  const styles = {
    indigo:
      "bg-indigo-500/10 text-indigo-400 border-indigo-500/20",
    emerald:
      "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    amber:
      "bg-amber-500/10 text-amber-400 border-amber-500/20",
    red:
      "bg-red-500/10 text-red-400 border-red-500/20",
    slate:
      "bg-white/5 text-slate-400 border-white/10",
  };

  return (
    <span
      className={`
        inline-flex items-center
        px-2.5 py-1 rounded-full
        text-[10px] uppercase
        tracking-widest font-bold border
        ${styles[color]}
      `}
    >
      {children}
    </span>
  );
}


function StatCard({
  label,
  value,
  sublabel,
  icon: Icon,
  iconClass,
}: {
  label: string;
  value: string;
  sublabel: string;
  icon: any;
  iconClass: string;
}) {
  return (
    <Card className="min-h-[150px]">
      <div className="flex items-center justify-between">
        <div
          className={`
            w-10 h-10 rounded-xl
            flex items-center justify-center
            bg-white/[0.03]
            border border-white/[0.05]
          `}
        >
          <Icon size={18} className={iconClass} />
        </div>
      </div>

      <div className="mt-5">
        <p className="text-[10px] uppercase font-bold tracking-widest text-slate-500">
          {label}
        </p>

        <h3 className="text-2xl font-black text-white tabular-nums mt-1">
          {value}
        </h3>

        <p className="text-[11px] text-slate-600 mt-1">
          {sublabel}
        </p>
      </div>
    </Card>
  );
}


// ============================================================
// LOADING STATE
// ============================================================

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-44 rounded-2xl bg-white/[0.03]" />

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-36 rounded-2xl bg-white/[0.03]"
          />
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="h-96 rounded-2xl bg-white/[0.03]" />
        <div className="h-96 rounded-2xl bg-white/[0.03]" />
      </div>
    </div>
  );
}


// ============================================================
// MAIN PARTNER DASHBOARD
// ============================================================

export default function PartnerDashboard() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [partner, setPartner] = useState<Partner | null>(null);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [commissions, setCommissions] = useState<Commission[]>([]);

  const [copied, setCopied] = useState(false);

  const loadPartnerDashboard = useCallback(
    async (showRefresh = false) => {
      if (showRefresh) {
        setRefreshing(true);
      }

      setError("");

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) {
          router.replace("/login");
          return;
        }

        const token = session.access_token;

        const headers = {
          Authorization: `Bearer ${token}`,
        };

        const [partnerRes, referralsRes, commissionsRes] =
          await Promise.all([
            fetch(`${API_BASE}/referrals/partner/me`, {
              headers,
            }),
            fetch(`${API_BASE}/referrals/partner/referrals`, {
              headers,
            }),
            fetch(`${API_BASE}/referrals/partner/commissions`, {
              headers,
            }),
          ]);

        if (partnerRes.status === 401) {
          await supabase.auth.signOut();
          router.replace("/login");
          return;
        }

        if (partnerRes.status === 404) {
          setError(
            "Your account is not registered as a DataAgent X partner yet.",
          );
          return;
        }

        if (partnerRes.status === 403) {
          setError(
            "Your partner account is currently inactive. Please contact DataAgent X support.",
          );
          return;
        }

        if (!partnerRes.ok) {
          throw new Error("Failed to load partner account");
        }

        if (!referralsRes.ok) {
          throw new Error("Failed to load referrals");
        }

        if (!commissionsRes.ok) {
          throw new Error("Failed to load commissions");
        }

        const partnerData = await partnerRes.json();
        const referralsData = await referralsRes.json();
        const commissionsData = await commissionsRes.json();

        setPartner(partnerData.partner || null);
        setReferrals(referralsData.referrals || []);
        setCommissions(commissionsData.commissions || []);
      } catch (err) {
        console.error("Partner dashboard load failed:", err);

        setError(
          "We couldn't load your partner dashboard. Please try again.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router],
  );


  useEffect(() => {
    loadPartnerDashboard();

    const {
      data: subscription,
    } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === "SIGNED_OUT" || !session) {
          router.replace("/login");
          return;
        }

        if (event === "SIGNED_IN") {
          await loadPartnerDashboard();
        }
      },
    );

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [loadPartnerDashboard, router]);


  // ============================================================
  // DERIVED STATS
  // ============================================================

  const convertedReferrals = useMemo(
    () =>
      referrals.filter(
        (referral) =>
          referral.status === "converted" ||
          Boolean(referral.converted_at),
      ).length,
    [referrals],
  );


  const pendingCommission = useMemo(
    () =>
      commissions
        .filter((commission) => commission.status === "pending")
        .reduce(
          (total, commission) =>
            total +
            Number(commission.amount || 0) *
              (Number(commission.commission_percentage || 0) /
                100),
          0,
        ),
    [commissions],
  );


  const paidCommission = useMemo(
    () =>
      commissions
        .filter((commission) => commission.status === "paid")
        .reduce(
          (total, commission) =>
            total +
            Number(commission.amount || 0) *
              (Number(commission.commission_percentage || 0) /
                100),
          0,
        ),
    [commissions],
  );


  const reversedCommission = useMemo(
    () =>
      commissions
        .filter((commission) => commission.status === "reversed")
        .reduce(
          (total, commission) =>
            total +
            Number(commission.amount || 0) *
              (Number(commission.commission_percentage || 0) /
                100),
          0,
        ),
    [commissions],
  );


  const referralLink =
    partner
      ? `https://www.dataagentx.app/?ref=${partner.referral_code}`
      : "";


  const totalEarned =
    pendingCommission +
    paidCommission -
    reversedCommission;


  // ============================================================
  // COPY LINK
  // ============================================================

  const copyReferralLink = async () => {
    if (!referralLink) return;

    try {
      await navigator.clipboard.writeText(referralLink);

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      window.prompt(
        "Copy your referral link:",
        referralLink,
      );
    }
  };


  // ============================================================
  // LOGOUT
  // ============================================================

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };


  // ============================================================
  // LOADING
  // ============================================================

  if (loading) {
    return (
      <main className="min-h-screen bg-[#070710] text-white">
        <div className="max-w-7xl mx-auto p-4 lg:p-8">
          <DashboardSkeleton />
        </div>
      </main>
    );
  }


  // ============================================================
  // ERROR
  // ============================================================

  if (error || !partner) {
    return (
      <main className="min-h-screen bg-[#070710] text-white flex items-center justify-center px-4">
        <div className="w-full max-w-md">
          <Card className="text-center py-10">
            <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-6">
              <XCircle
                size={30}
                className="text-red-400"
              />
            </div>

            <h1 className="text-xl font-black text-white mb-2">
              Partner Access
            </h1>

            <p className="text-sm text-slate-400 leading-relaxed mb-7">
              {error ||
                "Your partner account could not be found."}
            </p>

            <div className="flex gap-3 justify-center">
              <button
                onClick={() => loadPartnerDashboard(true)}
                className="
                  flex items-center gap-2
                  px-5 py-3 rounded-xl
                  bg-white/[0.05]
                  border border-white/[0.08]
                  text-sm font-bold text-slate-200
                  hover:bg-white/[0.08]
                  transition-colors
                "
              >
                <RefreshCw size={14} />
                Try again
              </button>

              <button
                onClick={() => router.push("/dashboard")}
                className="
                  flex items-center gap-2
                  px-5 py-3 rounded-xl
                  bg-indigo-600
                  hover:bg-indigo-500
                  text-sm font-black text-white
                  transition-colors
                "
              >
                Dashboard
                <ChevronRight size={14} />
              </button>
            </div>
          </Card>
        </div>
      </main>
    );
  }


  // ============================================================
  // DASHBOARD
  // ============================================================

  return (
    <div className="min-h-screen bg-[#070710] text-white font-sans">
      {/* Ambient glows */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-indigo-600/8 rounded-full blur-[120px]" />

        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-violet-600/6 rounded-full blur-[120px]" />
      </div>


      {/* Main */}
      <main className="relative z-10 min-h-screen">
        {/* Top bar */}
        <header
          className="
            sticky top-0 z-30
            bg-[#070710]/80
            backdrop-blur-xl
            border-b border-white/[0.05]
            px-4 lg:px-8 py-4
          "
        >
          <div
            className="
              max-w-7xl mx-auto
              flex items-center
              justify-between gap-4
            "
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Link2
                  size={16}
                  className="text-indigo-400"
                />

                <h1 className="text-base font-black text-white truncate">
                  Partner Portal
                </h1>

                <Badge color="emerald">
                  {statusLabel(partner.status)}
                </Badge>
              </div>

              <p className="text-[11px] text-slate-500 mt-1 truncate">
                {partner.name} · {partner.email}
              </p>
            </div>


            <div className="flex items-center gap-2">
              <button
                onClick={() => loadPartnerDashboard(true)}
                disabled={refreshing}
                className="
                  p-2.5 rounded-xl
                  bg-white/[0.03]
                  border border-white/[0.06]
                  text-slate-500
                  hover:text-white
                  hover:border-white/[0.10]
                  transition-colors
                  disabled:opacity-50
                "
                title="Refresh"
              >
                <RefreshCw
                  size={14}
                  className={
                    refreshing
                      ? "animate-spin"
                      : ""
                  }
                />
              </button>

              <button
                onClick={handleLogout}
                className="
                  p-2.5 rounded-xl
                  bg-white/[0.03]
                  border border-white/[0.06]
                  text-slate-500
                  hover:text-red-400
                  hover:border-red-500/20
                  transition-colors
                "
                title="Sign out"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </header>


        {/* Content */}
        <div className="max-w-7xl mx-auto p-4 lg:p-8 pb-12">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="space-y-5"
          >
            {/* Hero */}
            <Card
              className="
                overflow-hidden
                bg-gradient-to-br
                from-indigo-500/[0.10]
                via-[#0d0d14]
                to-violet-500/[0.06]
              "
            >
              <div className="relative">
                <div className="max-w-3xl">
                  <Badge color="indigo">
                    DataAgent X Partner Program
                  </Badge>

                  <h2 className="text-3xl lg:text-4xl font-black text-white mt-4 tracking-tight">
                    Grow with DataAgent X.
                  </h2>

                  <p className="text-sm lg:text-base text-slate-400 mt-3 max-w-2xl leading-relaxed">
                    Share your unique referral link with
                    ecommerce brands and earn{" "}
                    <span className="text-white font-bold">
                      {partner.commission_percentage}%
                      recurring commission
                    </span>{" "}
                    for{" "}
                    <span className="text-white font-bold">
                      {partner.commission_duration_months}
                      months
                    </span>{" "}
                    on customers you refer.
                  </p>
                </div>


                {/* Referral link */}
                <div className="mt-8">
                  <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500 mb-2">
                    Your referral link
                  </p>

                  <div
                    className="
                      flex flex-col sm:flex-row
                      gap-2
                    "
                  >
                    <div
                      className="
                        flex-1 min-w-0
                        flex items-center gap-3
                        px-4 py-3.5
                        rounded-xl
                        bg-black/20
                        border border-white/[0.08]
                      "
                    >
                      <Link2
                        size={15}
                        className="text-indigo-400 flex-shrink-0"
                      />

                      <span className="text-xs text-slate-300 truncate font-mono">
                        {referralLink}
                      </span>
                    </div>

                    <button
                      onClick={copyReferralLink}
                      className="
                        flex items-center
                        justify-center gap-2
                        px-5 py-3.5
                        rounded-xl
                        bg-white
                        text-black
                        text-xs font-black
                        hover:bg-slate-200
                        transition-colors
                        flex-shrink-0
                      "
                    >
                      {copied ? (
                        <>
                          <Check size={14} />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy size={14} />
                          Copy link
                        </>
                      )}
                    </button>

                    <a
                      href={referralLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="
                        flex items-center
                        justify-center gap-2
                        px-5 py-3.5
                        rounded-xl
                        bg-white/[0.05]
                        border border-white/[0.08]
                        text-xs font-bold
                        text-slate-300
                        hover:text-white
                        hover:bg-white/[0.08]
                        transition-colors
                      "
                    >
                      <ExternalLink size={14} />
                      Open
                    </a>
                  </div>
                </div>
              </div>
            </Card>


            {/* Stats */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              <StatCard
                label="Total Referrals"
                value={referrals.length.toLocaleString()}
                sublabel="People attributed to you"
                icon={Users}
                iconClass="text-indigo-400"
              />

              <StatCard
                label="Converted"
                value={convertedReferrals.toLocaleString()}
                sublabel="Customers who converted"
                icon={Check}
                iconClass="text-emerald-400"
              />

              <StatCard
                label="Pending"
                value={formatMoney(
                  pendingCommission,
                  commissions[0]?.currency || "USD",
                )}
                sublabel="Awaiting payout"
                icon={Wallet}
                iconClass="text-amber-400"
              />

              <StatCard
                label="Paid"
                value={formatMoney(
                  paidCommission,
                  commissions[0]?.currency || "USD",
                )}
                sublabel="Commission paid to you"
                icon={CircleDollarSign}
                iconClass="text-emerald-400"
              />
            </div>


            {/* Program details */}
            <Card>
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Partner Program
                  </h3>

                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Your current partnership terms
                  </p>
                </div>

                <Badge color="emerald">
                  Active
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                  <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    Commission
                  </p>

                  <p className="text-xl font-black text-white mt-1">
                    {partner.commission_percentage}%
                  </p>

                  <p className="text-[11px] text-slate-600 mt-1">
                    Recurring commission
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                  <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    Duration
                  </p>

                  <p className="text-xl font-black text-white mt-1">
                    {partner.commission_duration_months}
                  </p>

                  <p className="text-[11px] text-slate-600 mt-1">
                    Months per customer
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                  <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    Referral code
                  </p>

                  <p className="text-xl font-black text-indigo-400 mt-1 font-mono">
                    {partner.referral_code}
                  </p>

                  <p className="text-[11px] text-slate-600 mt-1">
                    Your unique code
                  </p>
                </div>
              </div>
            </Card>


            {/* Referrals + commission summary */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {/* Referrals */}
              <Card className="min-h-[420px]">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Recent Referrals
                    </h3>

                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Customers attributed to your link
                    </p>
                  </div>

                  <Badge color="indigo">
                    {referrals.length} total
                  </Badge>
                </div>

                {referrals.length === 0 ? (
                  <div className="flex flex-col items-center justify-center text-center min-h-[280px]">
                    <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mb-4">
                      <Users
                        size={24}
                        className="text-indigo-400"
                      />
                    </div>

                    <p className="text-sm font-bold text-slate-300">
                      No referrals yet
                    </p>

                    <p className="text-xs text-slate-600 max-w-xs mt-2 leading-relaxed">
                      Share your referral link with ecommerce
                      brands to start generating referrals.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[330px] overflow-y-auto pr-1">
                    {referrals.slice(0, 10).map((referral) => {
                      const converted =
                        referral.status === "converted" ||
                        Boolean(referral.converted_at);

                      return (
                        <div
                          key={referral.id}
                          className="
                            flex items-center
                            justify-between gap-3
                            p-3.5 rounded-xl
                            bg-white/[0.02]
                            border border-white/[0.04]
                          "
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-300 truncate">
                              Customer
                            </p>

                            <p className="text-[10px] text-slate-600 mt-1">
                              {formatDate(
                                referral.first_touch_at,
                              )}
                            </p>
                          </div>

                          <Badge
                            color={
                              converted
                                ? "emerald"
                                : "amber"
                            }
                          >
                            {converted
                              ? "Converted"
                              : statusLabel(
                                  referral.status,
                                )}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>


              {/* Commission */}
              <Card className="min-h-[420px]">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Commission History
                    </h3>

                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Your referral earnings
                    </p>
                  </div>

                  <Badge color="emerald">
                    {commissions.length} records
                  </Badge>
                </div>

                {commissions.length === 0 ? (
                  <div className="flex flex-col items-center justify-center text-center min-h-[280px]">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-4">
                      <CircleDollarSign
                        size={24}
                        className="text-emerald-400"
                      />
                    </div>

                    <p className="text-sm font-bold text-slate-300">
                      No commissions yet
                    </p>

                    <p className="text-xs text-slate-600 max-w-xs mt-2 leading-relaxed">
                      When a referred customer makes a
                      successful payment, your commission
                      will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[330px] overflow-y-auto pr-1">
                    {commissions.slice(0, 10).map(
                      (commission) => {
                        const commissionValue =
                          Number(
                            commission.amount || 0,
                          ) *
                          (Number(
                            commission.commission_percentage ||
                              0,
                          ) /
                            100);

                        const statusColor =
                          commission.status ===
                          "paid"
                            ? "emerald"
                            : commission.status ===
                                "reversed"
                              ? "red"
                              : "amber";

                        return (
                          <div
                            key={commission.id}
                            className="
                              flex items-center
                              justify-between gap-3
                              p-3.5 rounded-xl
                              bg-white/[0.02]
                              border border-white/[0.04]
                            "
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white">
                                {formatMoney(
                                  commissionValue,
                                  commission.currency ||
                                    "USD",
                                )}
                              </p>

                              <p className="text-[10px] text-slate-600 mt-1">
                                {formatDate(
                                  commission.earned_at,
                                )}
                              </p>
                            </div>

                            <Badge color={statusColor}>
                              {statusLabel(
                                commission.status,
                              )}
                            </Badge>
                          </div>
                        );
                      },
                    )}
                  </div>
                )}
              </Card>
            </div>


            {/* Earnings summary */}
            <Card>
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Earnings Overview
                  </h3>

                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Commission totals across your referrals
                  </p>
                </div>

                <CircleDollarSign
                  size={18}
                  className="text-emerald-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-amber-500/[0.04] border border-amber-500/10">
                  <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    Pending
                  </p>

                  <p className="text-2xl font-black text-amber-400 mt-1">
                    {formatMoney(
                      pendingCommission,
                      commissions[0]?.currency ||
                        "USD",
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-emerald-500/[0.04] border border-emerald-500/10">
                  <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    Paid
                  </p>

                  <p className="text-2xl font-black text-emerald-400 mt-1">
                    {formatMoney(
                      paidCommission,
                      commissions[0]?.currency ||
                        "USD",
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-red-500/[0.04] border border-red-500/10">
                  <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    Reversed
                  </p>

                  <p className="text-2xl font-black text-red-400 mt-1">
                    {formatMoney(
                      reversedCommission,
                      commissions[0]?.currency ||
                        "USD",
                    )}
                  </p>
                </div>
              </div>

              <div className="mt-5 pt-5 border-t border-white/[0.05] flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    Net commission
                  </p>

                  <p className="text-2xl font-black text-white mt-1">
                    {formatMoney(
                      totalEarned,
                      commissions[0]?.currency ||
                        "USD",
                    )}
                  </p>
                </div>

                <ArrowUpRight
                  size={20}
                  className="text-slate-600"
                />
              </div>
            </Card>


            {/* Help / CTA */}
            <Card
              className="
                bg-gradient-to-r
                from-white/[0.03]
                to-transparent
              "
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Ready to refer your next customer?
                  </h3>

                  <p className="text-[11px] text-slate-500 mt-1 max-w-xl">
                    Copy your referral link and share it with
                    ecommerce founders, agencies, consultants,
                    or anyone who could benefit from DataAgent X.
                  </p>
                </div>

                <button
                  onClick={copyReferralLink}
                  className="
                    flex items-center
                    justify-center gap-2
                    px-5 py-3
                    rounded-xl
                    bg-indigo-600
                    hover:bg-indigo-500
                    text-white
                    text-xs font-black
                    transition-colors
                    flex-shrink-0
                  "
                >
                  <Copy size={14} />
                  {copied
                    ? "Copied!"
                    : "Copy referral link"}
                </button>
              </div>
            </Card>
          </motion.div>
        </div>
      </main>
    </div>
  );
}