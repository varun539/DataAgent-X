"use client";
export const dynamic = "force-dynamic";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app";

type Partner = {
  id: string;
  name: string;
  email: string;
  referral_code: string;
  commission_percentage: number;
  commission_duration_months: number;
  status: string;
  user_id: string | null;
  created_at: string;
};

type Referral = {
  id: string;
  partner_id: string;
  referred_user_id: string;
  referral_code: string;
  first_touch_at: string;
  trial_started_at: string | null;
  converted_at: string | null;
  commission_eligible_until: string | null;
  status: string;
  created_at: string;
};

type Commission = {
  id: string;
  partner_id: string;
  referred_user_id: string;
  referral_id: string;
  subscription_id: string | null;
  payment_id: string | null;
  amount: number;
  commission_percentage: number;
  currency: string;
  status: string;
  earned_at: string;
  reversed_at: string | null;
  created_at: string;
};

type BusinessMetrics = {
  generated_at: string;
  total_users: number;
  paying_customers: number;
  starter_customers: number;
  pro_customers: number;
  trial_users: number;
  free_users: number;
  current_mrr: number;
  new_users_7d: number;
  new_users_30d: number;
  analyses_used: number;
  plan_breakdown: {
    starter: number;
    pro: number;
    trial: number;
    free: number;
  };
};

type Tab = "overview" | "partners" | "referrals" | "commissions";
type CommissionFilter = "all" | "pending" | "approved" | "paid" | "reversed";

export default function AdminPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [partners, setPartners] = useState<Partner[]>([]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [businessMetrics, setBusinessMetrics] =
    useState<BusinessMetrics | null>(null);

  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [commissionFilter, setCommissionFilter] =
    useState<CommissionFilter>("all");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [showCreatePartner, setShowCreatePartner] = useState(false);

  const [partnerName, setPartnerName] = useState("");
  const [partnerEmail, setPartnerEmail] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [commissionPercentage, setCommissionPercentage] = useState("30");
  const [commissionDuration, setCommissionDuration] = useState("12");
  const [creatingPartner, setCreatingPartner] = useState(false);

  const [updatingPartnerId, setUpdatingPartnerId] =
    useState<string | null>(null);

  const [showConnectPartner, setShowConnectPartner] = useState(false);
  const [selectedPartner, setSelectedPartner] =
    useState<Partner | null>(null);
  const [partnerAccountEmail, setPartnerAccountEmail] = useState("");
  const [connectingPartner, setConnectingPartner] = useState(false);

  const [refreshing, setRefreshing] = useState(false);

  async function getAccessToken() {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      throw new Error("You are not logged in.");
    }

    return session.access_token;
  }

  async function apiRequest(
    endpoint: string,
    options: RequestInit = {}
  ) {
    const token = await getAccessToken();

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });

    if (!response.ok) {
      let message = `Request failed (${response.status})`;

      try {
        const body = await response.json();

        if (body?.detail) {
          message = body.detail;
        }
      } catch {
        // Ignore JSON parsing errors.
      }

      throw new Error(message);
    }

    return response.json();
  }

  async function loadAdminData(showFullLoader = true) {
    try {
      if (showFullLoader) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }

      setError("");

      const [
        partnersResponse,
        referralsResponse,
        commissionsResponse,
      ] = await Promise.all([
        apiRequest("/referrals/admin/partners"),
        apiRequest("/referrals/admin/referrals"),
        apiRequest("/referrals/admin/commissions"),
      ]);

      setPartners(partnersResponse.partners || []);
      setReferrals(referralsResponse.referrals || []);
      setCommissions(commissionsResponse.commissions || []);

      // Business metrics are separate so referral admin data can still
      // load if this optional dashboard endpoint ever has a transient error.
      try {
        const metricsResponse = await apiRequest(
          "/billing/admin/metrics"
        );
        setBusinessMetrics(metricsResponse);
      } catch (metricsError) {
        console.error("Admin business metrics failed:", metricsError);
        setBusinessMetrics(null);
      }

      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to load admin data."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadAdminData();
  }, []);

  async function createPartner(event: React.FormEvent) {
    event.preventDefault();

    if (!partnerName.trim() || !partnerEmail.trim()) {
      setError("Partner name and email are required.");
      return;
    }

    try {
      setCreatingPartner(true);
      setError("");

      const response = await apiRequest("/referrals/admin/partners", {
        method: "POST",
        body: JSON.stringify({
          name: partnerName.trim(),
          email: partnerEmail.trim().toLowerCase(),
          referral_code: referralCode.trim() || null,
          commission_percentage: Number(commissionPercentage),
          commission_duration_months: Number(commissionDuration),
        }),
      });

      if (response.success) {
        setPartnerName("");
        setPartnerEmail("");
        setReferralCode("");
        setCommissionPercentage("30");
        setCommissionDuration("12");
        setShowCreatePartner(false);

        await loadAdminData(false);
      }
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to create partner."
      );
    } finally {
      setCreatingPartner(false);
    }
  }

  async function togglePartnerStatus(partner: Partner) {
    const isCurrentlyActive = partner.status === "active";
    const newStatus = isCurrentlyActive ? "inactive" : "active";

    const confirmed = window.confirm(
      isCurrentlyActive
        ? `Deactivate ${partner.name}?\n\nTheir referral link will stop accepting new customers. Existing referrals and commissions will remain preserved.`
        : `Activate ${partner.name}?\n\nTheir referral link will start accepting new customers again.`
    );

    if (!confirmed) {
      return;
    }

    try {
      setUpdatingPartnerId(partner.id);
      setError("");

      await apiRequest(
        `/referrals/admin/partners/${partner.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: newStatus,
          }),
        }
      );

      await loadAdminData(false);
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to update partner status."
      );
    } finally {
      setUpdatingPartnerId(null);
    }
  }

  async function connectPartnerAccount(event: React.FormEvent) {
    event.preventDefault();

    if (!selectedPartner) {
      return;
    }

    const email = partnerAccountEmail.trim().toLowerCase();

    if (!email) {
      setError("Partner email is required.");
      return;
    }

    try {
      setConnectingPartner(true);
      setError("");

      const response = await apiRequest(
        `/referrals/admin/partners/${selectedPartner.id}/connect`,
        {
          method: "POST",
          body: JSON.stringify({
            email,
          }),
        }
      );

      if (response.success) {
        setShowConnectPartner(false);
        setSelectedPartner(null);
        setPartnerAccountEmail("");
        await loadAdminData(false);
      }
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to connect partner account."
      );
    } finally {
      setConnectingPartner(false);
    }
  }

  function openConnectPartner(partner: Partner) {
    setSelectedPartner(partner);
    setPartnerAccountEmail(partner.email);
    setError("");
    setShowConnectPartner(true);
  }

  function closeConnectPartner() {
    if (connectingPartner) {
      return;
    }

    setShowConnectPartner(false);
    setSelectedPartner(null);
    setPartnerAccountEmail("");
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  const totalCommission = useMemo(
    () =>
      commissions.reduce(
        (sum, commission) => sum + Number(commission.amount || 0),
        0
      ),
    [commissions]
  );

  const pendingCommission = useMemo(
    () =>
      commissions
        .filter((commission) => commission.status === "pending")
        .reduce(
          (sum, commission) =>
            sum + Number(commission.amount || 0),
          0
        ),
    [commissions]
  );

  const approvedCommission = useMemo(
    () =>
      commissions
        .filter((commission) => commission.status === "approved")
        .reduce(
          (sum, commission) =>
            sum + Number(commission.amount || 0),
          0
        ),
    [commissions]
  );

  const paidCommission = useMemo(
    () =>
      commissions
        .filter((commission) => commission.status === "paid")
        .reduce(
          (sum, commission) =>
            sum + Number(commission.amount || 0),
          0
        ),
    [commissions]
  );

  const reversedCommission = useMemo(
    () =>
      commissions
        .filter((commission) => commission.status === "reversed")
        .reduce(
          (sum, commission) =>
            sum + Number(commission.amount || 0),
          0
        ),
    [commissions]
  );

  const netCommission = useMemo(
    () =>
      pendingCommission +
      approvedCommission +
      paidCommission -
      reversedCommission,
    [
      pendingCommission,
      approvedCommission,
      paidCommission,
      reversedCommission,
    ]
  );

  const convertedReferrals = useMemo(
    () =>
      referrals.filter(
        (referral) => referral.status === "converted"
      ).length,
    [referrals]
  );

  const attributedReferrals = useMemo(
    () =>
      referrals.filter(
        (referral) => referral.status === "attributed"
      ).length,
    [referrals]
  );

  const conversionRate =
    referrals.length > 0
      ? (convertedReferrals / referrals.length) * 100
      : 0;

  const activePartners = partners.filter(
    (partner) => partner.status === "active"
  ).length;

  const connectedPartners = partners.filter(
    (partner) => Boolean(partner.user_id)
  ).length;

  const topPartners = useMemo(() => {
    return [...partners]
      .map((partner) => {
        const partnerReferrals = referrals.filter(
          (referral) => referral.partner_id === partner.id
        );
        const partnerCommissions = commissions.filter(
          (commission) => commission.partner_id === partner.id
        );

        const commissionTotal = partnerCommissions.reduce(
          (sum, commission) =>
            sum + Number(commission.amount || 0),
          0
        );

        const converted = partnerReferrals.filter(
          (referral) => referral.status === "converted"
        ).length;

        return {
          ...partner,
          referralCount: partnerReferrals.length,
          converted,
          commissionTotal,
        };
      })
      .sort((a, b) => {
        if (b.converted !== a.converted) {
          return b.converted - a.converted;
        }

        return b.referralCount - a.referralCount;
      })
      .slice(0, 5);
  }, [partners, referrals, commissions]);

  const filteredCommissions = useMemo(() => {
    if (commissionFilter === "all") {
      return commissions;
    }

    return commissions.filter(
      (commission) => commission.status === commissionFilter
    );
  }, [commissions, commissionFilter]);

  const planTotal =
    (businessMetrics?.plan_breakdown.starter || 0) +
    (businessMetrics?.plan_breakdown.pro || 0) +
    (businessMetrics?.plan_breakdown.trial || 0) +
    (businessMetrics?.plan_breakdown.free || 0);

  function planPercentage(value: number) {
    if (!planTotal) return 0;
    return Math.round((value / planTotal) * 100);
  }

  function formatDate(date: string | null) {
    if (!date) return "—";

    return new Date(date).toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function formatDateTime(date: string | null) {
    if (!date) return "—";

    return new Date(date).toLocaleString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function formatMoney(amount: number, currency = "USD") {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(amount || 0));
  }

  function statusClass(status: string) {
    switch (status) {
      case "active":
      case "converted":
      case "approved":
      case "paid":
        return "status success";

      case "pending":
      case "attributed":
        return "status warning";

      case "reversed":
      case "inactive":
      case "cancelled":
        return "status danger";

      default:
        return "status";
    }
  }

  function openTab(tab: Tab) {
    setActiveTab(tab);
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  if (loading) {
    return (
      <main className="admin-page">
        <div className="admin-loading">
          <div className="admin-spinner" />
          <p>Loading DataAgent X Admin...</p>
          <small>Preparing your business dashboard</small>
        </div>
      </main>
    );
  }

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-header">
          <div>
            <div className="eyebrow-row">
              <p className="admin-eyebrow">DATAAGENT X</p>
              <span className="owner-pill">OWNER CONSOLE</span>
            </div>
            <h1>Business Control Center</h1>
            <p className="admin-subtitle">
              Revenue, users, growth and referral performance in one place.
            </p>

            {lastSyncedAt && (
              <p className="last-sync">
                Last synced {formatDateTime(lastSyncedAt)}
              </p>
            )}
          </div>

          <div className="header-actions">
            <button
              className="secondary-button refresh-button"
              onClick={() => loadAdminData(false)}
              disabled={refreshing}
            >
              <span className={refreshing ? "refresh-spin" : ""}>
                ↻
              </span>
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>

            <button className="admin-signout" onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>

        {error && (
          <div className="admin-error">
            <span>{error}</span>

            <button onClick={() => setError("")}>
              ×
            </button>
          </div>
        )}

        <nav className="admin-tabs">
          {(
            [
              ["overview", "Overview"],
              ["partners", "Partners"],
              ["referrals", "Referrals"],
              ["commissions", "Commissions"],
            ] as [Tab, string][]
          ).map(([tab, label]) => (
            <button
              key={tab}
              className={activeTab === tab ? "active" : ""}
              onClick={() => setActiveTab(tab)}
            >
              {label}
            </button>
          ))}
        </nav>

        {activeTab === "overview" && (
          <section>
            <div className="hero-panel">
              <div>
                <span className="hero-kicker">LIVE BUSINESS SNAPSHOT</span>
                <h2>
                  Your growth engine at a glance.
                </h2>
                <p>
                  Current customer state comes from the production usage
                  records. Referral metrics come from your partner engine.
                </p>
              </div>

              <div className="hero-metric">
                <span>Current MRR</span>
                <strong>
                  {businessMetrics
                    ? formatMoney(businessMetrics.current_mrr)
                    : "—"}
                </strong>
                <small>Based on current paid plans</small>
              </div>
            </div>

            <div className="admin-stats primary-stats">
              <button
                className="stat-card interactive"
                onClick={() => openTab("overview")}
              >
                <div className="stat-topline">
                  <span className="stat-label">Total Users</span>
                  <span className="stat-icon">👥</span>
                </div>
                <strong>
                  {businessMetrics
                    ? businessMetrics.total_users.toLocaleString()
                    : "—"}
                </strong>
                <small>
                  {businessMetrics
                    ? `+${businessMetrics.new_users_30d} in 30d`
                    : "Usage records"}
                </small>
              </button>

              <button
                className="stat-card interactive"
                onClick={() => openTab("overview")}
              >
                <div className="stat-topline">
                  <span className="stat-label">Paying Customers</span>
                  <span className="stat-icon">💳</span>
                </div>
                <strong>
                  {businessMetrics
                    ? businessMetrics.paying_customers.toLocaleString()
                    : "—"}
                </strong>
                <small>
                  {businessMetrics
                    ? `${businessMetrics.pro_customers} Pro · ${businessMetrics.starter_customers} Starter`
                    : "Paid plans"}
                </small>
              </button>

              <button
                className="stat-card interactive"
                onClick={() => openTab("referrals")}
              >
                <div className="stat-topline">
                  <span className="stat-label">Referred Customers</span>
                  <span className="stat-icon">🔗</span>
                </div>
                <strong>{convertedReferrals}</strong>
                <small>
                  {conversionRate.toFixed(1)}% of referred signups converted
                </small>
              </button>

              <button
                className="stat-card interactive"
                onClick={() => openTab("partners")}
              >
                <div className="stat-topline">
                  <span className="stat-label">Active Partners</span>
                  <span className="stat-icon">🤝</span>
                </div>
                <strong>{activePartners}</strong>
                <small>
                  {connectedPartners} connected account
                  {connectedPartners === 1 ? "" : "s"}
                </small>
              </button>

              <button
                className="stat-card interactive"
                onClick={() => openTab("commissions")}
              >
                <div className="stat-topline">
                  <span className="stat-label">Pending Payouts</span>
                  <span className="stat-icon">⏳</span>
                </div>
                <strong>{formatMoney(pendingCommission)}</strong>
                <small>Partner commissions awaiting payout</small>
              </button>

              <button
                className="stat-card interactive"
                onClick={() => openTab("commissions")}
              >
                <div className="stat-topline">
                  <span className="stat-label">Net Commission</span>
                  <span className="stat-icon">💰</span>
                </div>
                <strong>{formatMoney(netCommission)}</strong>
                <small>
                  Earned + approved + paid − reversed
                </small>
              </button>
            </div>

            <div className="dashboard-grid">
              <section className="admin-section dashboard-card">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">CUSTOMER BASE</span>
                    <h2>User mix</h2>
                    <p>Current users by subscription state.</p>
                  </div>
                </div>

                <div className="plan-total">
                  <strong>
                    {businessMetrics
                      ? businessMetrics.total_users.toLocaleString()
                      : "—"}
                  </strong>
                  <span>Total users</span>
                </div>

                <div className="plan-bars">
                  {[
                    [
                      "Pro",
                      businessMetrics?.plan_breakdown.pro || 0,
                      "plan-pro",
                    ],
                    [
                      "Starter",
                      businessMetrics?.plan_breakdown.starter || 0,
                      "plan-starter",
                    ],
                    [
                      "Trial",
                      businessMetrics?.plan_breakdown.trial || 0,
                      "plan-trial",
                    ],
                    [
                      "Free",
                      businessMetrics?.plan_breakdown.free || 0,
                      "plan-free",
                    ],
                  ].map(([label, value, cls]) => {
                    const numericValue = Number(value);

                    return (
                      <div className="plan-row" key={label}>
                        <div className="plan-row-head">
                          <span>{label}</span>
                          <strong>
                            {numericValue.toLocaleString()}
                          </strong>
                        </div>
                        <div className="plan-bar-track">
                          <div
                            className={`plan-bar ${cls}`}
                            style={{
                              width: `${Math.max(
                                numericValue > 0
                                  ? planPercentage(numericValue)
                                  : 0,
                                numericValue > 0 ? 6 : 0
                              )}%`,
                            }}
                          />
                        </div>
                        <small>
                          {planPercentage(numericValue)}%
                        </small>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="admin-section dashboard-card">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">REFERRAL FUNNEL</span>
                    <h2>Partner program pulse</h2>
                    <p>See where referred customers are moving.</p>
                  </div>
                  <button
                    className="secondary-button compact-button"
                    onClick={() => openTab("referrals")}
                  >
                    Open referrals
                  </button>
                </div>

                <div className="funnel">
                  <button
                    className="funnel-row"
                    onClick={() => openTab("referrals")}
                  >
                    <span>Attributed</span>
                    <strong>{attributedReferrals}</strong>
                    <div className="funnel-track">
                      <span
                        style={{
                          width: `${Math.max(
                            referrals.length
                              ? (attributedReferrals / referrals.length) *
                                  100
                              : 0,
                            attributedReferrals ? 8 : 0
                          )}%`,
                        }}
                      />
                    </div>
                  </button>

                  <button
                    className="funnel-row"
                    onClick={() => openTab("referrals")}
                  >
                    <span>Converted</span>
                    <strong>{convertedReferrals}</strong>
                    <div className="funnel-track">
                      <span
                        style={{
                          width: `${Math.max(
                            referrals.length
                              ? (convertedReferrals / referrals.length) *
                                  100
                              : 0,
                            convertedReferrals ? 8 : 0
                          )}%`,
                        }}
                      />
                    </div>
                  </button>

                  <div className="funnel-summary">
                    <div>
                      <span>Conversion rate</span>
                      <strong>{conversionRate.toFixed(1)}%</strong>
                    </div>
                    <div>
                      <span>Referred users</span>
                      <strong>{referrals.length}</strong>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <div className="dashboard-grid">
              <section className="admin-section dashboard-card">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">PARTNER PERFORMANCE</span>
                    <h2>Top referral partners</h2>
                    <p>Most converted referred customers.</p>
                  </div>
                  <button
                    className="secondary-button compact-button"
                    onClick={() => openTab("partners")}
                  >
                    Manage partners
                  </button>
                </div>

                {topPartners.length === 0 ? (
                  <div className="empty-state small-empty">
                    No partners yet.
                  </div>
                ) : (
                  <div className="mini-partners">
                    {topPartners.map((partner, index) => (
                      <button
                        className="mini-partner-row"
                        key={partner.id}
                        onClick={() => openTab("partners")}
                      >
                        <span className="rank-badge">
                          {index + 1}
                        </span>

                        <span className="mini-partner-main">
                          <strong>{partner.name}</strong>
                          <small>
                            {partner.referralCount} referral
                            {partner.referralCount === 1 ? "" : "s"} ·{" "}
                            {partner.converted} converted
                          </small>
                        </span>

                        <span className="mini-partner-money">
                          {formatMoney(partner.commissionTotal)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="admin-section dashboard-card">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">CASH OUT</span>
                    <h2>Commission ledger</h2>
                    <p>Current partner obligations and reversals.</p>
                  </div>
                  <button
                    className="secondary-button compact-button"
                    onClick={() => openTab("commissions")}
                  >
                    View ledger
                  </button>
                </div>

                <div className="ledger-grid">
                  <div>
                    <span>Pending</span>
                    <strong>{formatMoney(pendingCommission)}</strong>
                    <small>Needs payout</small>
                  </div>

                  <div>
                    <span>Approved</span>
                    <strong>{formatMoney(approvedCommission)}</strong>
                    <small>Ready to pay</small>
                  </div>

                  <div>
                    <span>Paid</span>
                    <strong>{formatMoney(paidCommission)}</strong>
                    <small>Already paid</small>
                  </div>

                  <div>
                    <span>Reversed</span>
                    <strong>{formatMoney(reversedCommission)}</strong>
                    <small>Removed from payable total</small>
                  </div>
                </div>
              </section>
            </div>

            <section className="admin-section">
              <div className="section-heading">
                <div>
                  <span className="section-kicker">ACTIVITY</span>
                  <h2>Recent commissions</h2>
                  <p>Latest partner earnings and reversals.</p>
                </div>

                <button
                  className="secondary-button"
                  onClick={() => openTab("commissions")}
                >
                  View all
                </button>
              </div>

              {commissions.length === 0 ? (
                <div className="empty-state">
                  No commissions yet.
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Partner</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Payment</th>
                        <th>Earned</th>
                      </tr>
                    </thead>

                    <tbody>
                      {commissions.slice(0, 8).map((commission) => {
                        const partner = partners.find(
                          (item) => item.id === commission.partner_id
                        );

                        return (
                          <tr key={commission.id}>
                            <td>
                              <strong>
                                {partner?.name ||
                                  commission.partner_id.slice(0, 8)}
                              </strong>
                            </td>

                            <td>
                              {formatMoney(
                                Number(commission.amount || 0),
                                commission.currency || "USD"
                              )}
                            </td>

                            <td>
                              <span
                                className={statusClass(
                                  commission.status
                                )}
                              >
                                {commission.status}
                              </span>
                            </td>

                            <td>
                              <code>
                                {commission.payment_id
                                  ? commission.payment_id.slice(0, 14)
                                  : "—"}
                              </code>
                            </td>

                            <td>
                              {formatDate(commission.earned_at)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </section>
        )}

        {activeTab === "partners" && (
          <section className="admin-section">
            <div className="section-heading">
              <div>
                <span className="section-kicker">PARTNER MANAGEMENT</span>
                <h2>Partners</h2>
                <p>
                  Create, connect and manage referral partners.
                </p>
              </div>

              <button
                className="primary-button"
                onClick={() => setShowCreatePartner(true)}
              >
                + Add Partner
              </button>
            </div>

            <div className="summary-strip">
              <div>
                <span>Total</span>
                <strong>{partners.length}</strong>
              </div>
              <div>
                <span>Active</span>
                <strong>{activePartners}</strong>
              </div>
              <div>
                <span>Connected</span>
                <strong>{connectedPartners}</strong>
              </div>
              <div>
                <span>Referrals</span>
                <strong>{referrals.length}</strong>
              </div>
            </div>

            {partners.length === 0 ? (
              <div className="empty-state">
                No partners yet.
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Partner</th>
                      <th>Referral Code</th>
                      <th>Commission</th>
                      <th>Duration</th>
                      <th>Status</th>
                      <th>Connection</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    {partners.map((partner) => {
                      const updating =
                        updatingPartnerId === partner.id;

                      return (
                        <tr key={partner.id}>
                          <td>
                            <strong>{partner.name}</strong>
                            <small>{partner.email}</small>
                          </td>

                          <td>
                            <code>{partner.referral_code}</code>
                          </td>

                          <td>
                            {Number(
                              partner.commission_percentage
                            ).toFixed(0)}
                            %
                          </td>

                          <td>
                            {partner.commission_duration_months} months
                          </td>

                          <td>
                            <span
                              className={statusClass(partner.status)}
                            >
                              {partner.status}
                            </span>
                          </td>

                          <td>
                            {partner.user_id ? (
                              <span className="connection-status connected">
                                ● Connected
                              </span>
                            ) : (
                              <button
                                className="action-button connect-button"
                                onClick={() =>
                                  openConnectPartner(partner)
                                }
                                disabled={updating}
                              >
                                Connect Account
                              </button>
                            )}
                          </td>

                          <td>
                            <button
                              className={
                                partner.status === "active"
                                  ? "action-button danger-button"
                                  : "action-button activate-button"
                              }
                              onClick={() =>
                                togglePartnerStatus(partner)
                              }
                              disabled={updating}
                            >
                              {updating
                                ? "Updating..."
                                : partner.status === "active"
                                  ? "Deactivate"
                                  : "Activate"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeTab === "referrals" && (
          <section className="admin-section">
            <div className="section-heading">
              <div>
                <span className="section-kicker">ATTRIBUTION</span>
                <h2>Referrals</h2>
                <p>
                  Customer attribution and conversion tracking.
                </p>
              </div>

              <div className="inline-actions">
                <div className="metric-chip">
                  <span>Total</span>
                  <strong>{referrals.length}</strong>
                </div>
                <div className="metric-chip">
                  <span>Converted</span>
                  <strong>{convertedReferrals}</strong>
                </div>
                <div className="metric-chip">
                  <span>Rate</span>
                  <strong>{conversionRate.toFixed(1)}%</strong>
                </div>
              </div>
            </div>

            {referrals.length === 0 ? (
              <div className="empty-state">
                No referrals yet.
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Referral Code</th>
                      <th>Customer</th>
                      <th>First Touch</th>
                      <th>Converted</th>
                      <th>Eligible Until</th>
                      <th>Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {referrals.map((referral) => (
                      <tr key={referral.id}>
                        <td>
                          <code>{referral.referral_code}</code>
                        </td>

                        <td>
                          <code>
                            {referral.referred_user_id.slice(0, 12)}
                            ...
                          </code>
                        </td>

                        <td>
                          {formatDate(referral.first_touch_at)}
                        </td>

                        <td>
                          {formatDate(referral.converted_at)}
                        </td>

                        <td>
                          {formatDate(
                            referral.commission_eligible_until
                          )}
                        </td>

                        <td>
                          <span
                            className={statusClass(referral.status)}
                          >
                            {referral.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeTab === "commissions" && (
          <section className="admin-section">
            <div className="section-heading">
              <div>
                <span className="section-kicker">PAYOUT LEDGER</span>
                <h2>Commissions</h2>
                <p>
                  Track partner earnings, payouts and reversals.
                </p>
              </div>

              <div className="commission-summary">
                <div>
                  <span>Pending</span>
                  <strong>{formatMoney(pendingCommission)}</strong>
                </div>
                <div>
                  <span>Approved</span>
                  <strong>{formatMoney(approvedCommission)}</strong>
                </div>
                <div>
                  <span>Paid</span>
                  <strong>{formatMoney(paidCommission)}</strong>
                </div>
                <div>
                  <span>Reversed</span>
                  <strong>{formatMoney(reversedCommission)}</strong>
                </div>
              </div>
            </div>

            <div className="commission-filters">
              {(
                [
                  ["all", "All"],
                  ["pending", "Pending"],
                  ["approved", "Approved"],
                  ["paid", "Paid"],
                  ["reversed", "Reversed"],
                ] as [CommissionFilter, string][]
              ).map(([filter, label]) => (
                <button
                  key={filter}
                  className={
                    commissionFilter === filter
                      ? "filter-pill active"
                      : "filter-pill"
                  }
                  onClick={() => setCommissionFilter(filter)}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredCommissions.length === 0 ? (
              <div className="empty-state">
                No commissions match this filter.
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Partner</th>
                      <th>Amount</th>
                      <th>Rate</th>
                      <th>Payment</th>
                      <th>Status</th>
                      <th>Earned</th>
                      <th>Reversed</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredCommissions.map((commission) => {
                      const partner = partners.find(
                        (item) => item.id === commission.partner_id
                      );

                      return (
                        <tr key={commission.id}>
                          <td>
                            <strong>
                              {partner?.name ||
                                commission.partner_id.slice(0, 8)}
                            </strong>
                            <small>
                              Customer{" "}
                              {commission.referred_user_id.slice(
                                0,
                                8
                              )}
                            </small>
                          </td>

                          <td>
                            {formatMoney(
                              Number(commission.amount || 0),
                              commission.currency || "USD"
                            )}
                          </td>

                          <td>
                            {Number(
                              commission.commission_percentage
                            ).toFixed(0)}
                            %
                          </td>

                          <td>
                            <code>
                              {commission.payment_id
                                ? commission.payment_id.slice(0, 14)
                                : "—"}
                            </code>
                          </td>

                          <td>
                            <span
                              className={statusClass(
                                commission.status
                              )}
                            >
                              {commission.status}
                            </span>
                          </td>

                          <td>
                            {formatDate(commission.earned_at)}
                          </td>

                          <td>
                            {formatDate(commission.reversed_at)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {showConnectPartner && selectedPartner && (
          <div
            className="modal-backdrop"
            onClick={closeConnectPartner}
          >
            <div
              className="admin-modal"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <span className="section-kicker">PARTNER ONBOARDING</span>
                  <h2>Connect Partner Account</h2>
                  <p>
                    Link the partner to their existing DataAgent X
                    account.
                  </p>
                </div>

                <button
                  className="modal-close"
                  onClick={closeConnectPartner}
                  disabled={connectingPartner}
                >
                  ×
                </button>
              </div>

              <div className="partner-connect-info">
                <div>
                  <span>Partner</span>
                  <strong>{selectedPartner.name}</strong>
                </div>

                <div>
                  <span>Partner email</span>
                  <strong>{selectedPartner.email}</strong>
                </div>

                <div>
                  <span>Referral code</span>
                  <strong>
                    {selectedPartner.referral_code}
                  </strong>
                </div>
              </div>

              <form onSubmit={connectPartnerAccount}>
                <label>
                  Partner account email
                  <input
                    type="email"
                    value={partnerAccountEmail}
                    onChange={(event) =>
                      setPartnerAccountEmail(
                        event.target.value.toLowerCase()
                      )
                    }
                    autoComplete="email"
                    disabled={connectingPartner}
                  />
                  <small>
                    The partner must already have a DataAgent X
                    account using this email address. The backend
                    verifies the account before connecting it.
                  </small>
                </label>

                <button
                  type="submit"
                  className="primary-button full-width"
                  disabled={connectingPartner}
                >
                  {connectingPartner
                    ? "Finding & Connecting..."
                    : "Find & Connect Account"}
                </button>
              </form>
            </div>
          </div>
        )}

        {showCreatePartner && (
          <div
            className="modal-backdrop"
            onClick={() => setShowCreatePartner(false)}
          >
            <div
              className="admin-modal"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <span className="section-kicker">PARTNER PROGRAM</span>
                  <h2>Add Partner</h2>
                  <p>
                    Create a new referral partner and tracking code.
                  </p>
                </div>

                <button
                  className="modal-close"
                  onClick={() => setShowCreatePartner(false)}
                  disabled={creatingPartner}
                >
                  ×
                </button>
              </div>

              <form onSubmit={createPartner}>
                <label>
                  Partner name
                  <input
                    value={partnerName}
                    onChange={(event) =>
                      setPartnerName(event.target.value)
                    }
                    placeholder="GrowthX"
                    disabled={creatingPartner}
                  />
                </label>

                <label>
                  Email
                  <input
                    type="email"
                    value={partnerEmail}
                    onChange={(event) =>
                      setPartnerEmail(event.target.value)
                    }
                    placeholder="hello@growthx.com"
                    autoComplete="email"
                    disabled={creatingPartner}
                  />
                </label>

                <label>
                  Referral code
                  <input
                    value={referralCode}
                    onChange={(event) =>
                      setReferralCode(
                        event.target.value.toUpperCase()
                      )
                    }
                    placeholder="GROWTHX"
                    disabled={creatingPartner}
                  />

                  <small>
                    Leave blank to generate a unique code
                    automatically.
                  </small>
                </label>

                <div className="form-row">
                  <label>
                    Commission %
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={commissionPercentage}
                      onChange={(event) =>
                        setCommissionPercentage(
                          event.target.value
                        )
                      }
                      disabled={creatingPartner}
                    />
                  </label>

                  <label>
                    Duration (months)
                    <input
                      type="number"
                      min="1"
                      value={commissionDuration}
                      onChange={(event) =>
                        setCommissionDuration(
                          event.target.value
                        )
                      }
                      disabled={creatingPartner}
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  className="primary-button full-width"
                  disabled={creatingPartner}
                >
                  {creatingPartner
                    ? "Creating..."
                    : "Create Partner"}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      <style jsx>{`
        .admin-page {
          min-height: 100vh;
          background:
            radial-gradient(circle at top left, rgba(17, 24, 39, 0.035), transparent 32%),
            #f6f7f9;
          color: #111827;
          padding: 36px 24px 56px;
        }

        .admin-shell {
          max-width: 1280px;
          margin: 0 auto;
        }

        .admin-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 24px;
          margin-bottom: 26px;
        }

        .eyebrow-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .admin-eyebrow {
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.14em;
          margin: 0;
          opacity: 0.58;
        }

        .owner-pill {
          border: 1px solid #dbe2ea;
          background: #ffffff;
          color: #475569;
          border-radius: 999px;
          padding: 4px 9px;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.08em;
        }

        .admin-header h1 {
          font-size: 38px;
          line-height: 1.08;
          margin: 10px 0 0;
          letter-spacing: -0.025em;
        }

        .admin-subtitle {
          margin: 9px 0 0;
          color: #667085;
          max-width: 680px;
        }

        .last-sync {
          margin: 8px 0 0;
          color: #98a2b3;
          font-size: 12px;
        }

        .header-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .admin-signout,
        .secondary-button,
        .primary-button {
          border-radius: 10px;
          padding: 10px 14px;
          font-weight: 700;
          cursor: pointer;
          border: 1px solid #d7dde5;
          transition:
            transform 0.16s ease,
            box-shadow 0.16s ease,
            background 0.16s ease;
        }

        .admin-signout,
        .secondary-button {
          background: #ffffff;
          color: #111827;
        }

        .primary-button {
          background: #111827;
          color: #ffffff;
          border-color: #111827;
        }

        .admin-signout:hover:not(:disabled),
        .secondary-button:hover:not(:disabled),
        .primary-button:hover:not(:disabled),
        .action-button:hover:not(:disabled),
        .stat-card.interactive:hover {
          transform: translateY(-1px);
          box-shadow: 0 8px 24px rgba(16, 24, 40, 0.07);
        }

        .primary-button:disabled,
        .secondary-button:disabled,
        .admin-signout:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .refresh-button {
          display: inline-flex;
          align-items: center;
          gap: 8px;
        }

        .refresh-spin {
          display: inline-block;
          animation: spin 0.7s linear infinite;
        }

        .admin-tabs {
          display: flex;
          gap: 4px;
          border-bottom: 1px solid #e4e7ec;
          margin-bottom: 26px;
          overflow-x: auto;
        }

        .admin-tabs button {
          border: 0;
          background: transparent;
          padding: 12px 16px 11px;
          cursor: pointer;
          color: #667085;
          font-weight: 700;
          white-space: nowrap;
          border-bottom: 2px solid transparent;
        }

        .admin-tabs button.active {
          color: #111827;
          border-bottom-color: #111827;
        }

        .hero-panel {
          display: grid;
          grid-template-columns: 1fr 320px;
          gap: 22px;
          align-items: stretch;
          margin-bottom: 18px;
          padding: 24px;
          border-radius: 18px;
          border: 1px solid #dfe4ea;
          background:
            linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
          box-shadow: 0 14px 40px rgba(16, 24, 40, 0.04);
        }

        .hero-kicker,
        .section-kicker {
          display: block;
          color: #6b7280;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.11em;
        }

        .hero-panel h2 {
          margin: 8px 0 6px;
          font-size: 28px;
          letter-spacing: -0.02em;
        }

        .hero-panel p {
          margin: 0;
          color: #667085;
          max-width: 700px;
          line-height: 1.55;
        }

        .hero-metric {
          padding: 18px;
          border-radius: 14px;
          background: #111827;
          color: #ffffff;
          display: flex;
          flex-direction: column;
          justify-content: center;
        }

        .hero-metric span {
          font-size: 12px;
          opacity: 0.7;
          font-weight: 700;
        }

        .hero-metric strong {
          font-size: 34px;
          margin: 6px 0 4px;
          letter-spacing: -0.03em;
        }

        .hero-metric small {
          opacity: 0.65;
        }

        .admin-stats {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 14px;
          margin-bottom: 18px;
        }

        .stat-card {
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: 14px;
          padding: 18px;
          text-align: left;
          color: #111827;
          min-height: 142px;
        }

        .stat-card.interactive {
          cursor: pointer;
          transition:
            transform 0.16s ease,
            box-shadow 0.16s ease,
            border-color 0.16s ease;
        }

        .stat-topline {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .stat-label {
          color: #667085;
          font-size: 12px;
          font-weight: 700;
        }

        .stat-icon {
          font-size: 18px;
        }

        .stat-card strong {
          display: block;
          font-size: 29px;
          margin: 10px 0 5px;
          letter-spacing: -0.03em;
        }

        .stat-card small {
          color: #98a2b3;
          line-height: 1.4;
        }

        .dashboard-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 18px;
          margin-bottom: 18px;
        }

        .admin-section {
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: 14px;
          padding: 22px;
          box-shadow: 0 7px 24px rgba(16, 24, 40, 0.035);
        }

        .dashboard-card {
          min-height: 340px;
        }

        .section-heading {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 18px;
          margin-bottom: 18px;
        }

        .section-heading h2 {
          margin: 6px 0 0;
          font-size: 20px;
          letter-spacing: -0.01em;
        }

        .section-heading p {
          margin: 5px 0 0;
          color: #667085;
          font-size: 14px;
          line-height: 1.45;
        }

        .compact-button {
          padding: 8px 11px;
          white-space: nowrap;
        }

        .plan-total {
          display: flex;
          align-items: baseline;
          gap: 8px;
          padding: 10px 0 16px;
        }

        .plan-total strong {
          font-size: 28px;
        }

        .plan-total span {
          color: #667085;
          font-size: 13px;
        }

        .plan-bars {
          display: flex;
          flex-direction: column;
          gap: 15px;
        }

        .plan-row-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          font-size: 13px;
          margin-bottom: 6px;
        }

        .plan-row-head span {
          color: #475467;
        }

        .plan-row-head strong {
          color: #111827;
        }

        .plan-bar-track {
          width: 100%;
          height: 8px;
          border-radius: 999px;
          background: #eef2f6;
          overflow: hidden;
        }

        .plan-bar {
          height: 100%;
          border-radius: inherit;
          transition: width 0.45s ease;
        }

        .plan-pro {
          background: #111827;
        }

        .plan-starter {
          background: #64748b;
        }

        .plan-trial {
          background: #a1a1aa;
        }

        .plan-free {
          background: #d1d5db;
        }

        .plan-row > small {
          display: block;
          text-align: right;
          color: #98a2b3;
          margin-top: 4px;
          font-size: 11px;
        }

        .funnel {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .funnel-row {
          display: grid;
          grid-template-columns: 88px 52px 1fr;
          align-items: center;
          gap: 10px;
          border: 0;
          padding: 8px 0;
          background: transparent;
          cursor: pointer;
          text-align: left;
        }

        .funnel-row > span {
          color: #475467;
          font-size: 13px;
          font-weight: 600;
        }

        .funnel-row > strong {
          font-size: 14px;
        }

        .funnel-track {
          height: 9px;
          border-radius: 999px;
          background: #eef2f6;
          overflow: hidden;
        }

        .funnel-track span {
          display: block;
          height: 100%;
          border-radius: inherit;
          background: #111827;
          transition: width 0.45s ease;
        }

        .funnel-summary {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-top: 10px;
        }

        .funnel-summary > div {
          padding: 13px;
          border-radius: 11px;
          background: #f8fafc;
          border: 1px solid #e8ecf1;
        }

        .funnel-summary span,
        .ledger-grid span {
          display: block;
          color: #667085;
          font-size: 12px;
        }

        .funnel-summary strong {
          display: block;
          margin-top: 4px;
          font-size: 20px;
        }

        .mini-partners {
          display: flex;
          flex-direction: column;
        }

        .mini-partner-row {
          display: grid;
          grid-template-columns: 30px 1fr auto;
          gap: 10px;
          align-items: center;
          width: 100%;
          padding: 12px 0;
          border: 0;
          border-bottom: 1px solid #f0f2f5;
          background: transparent;
          text-align: left;
          cursor: pointer;
        }

        .mini-partner-row:last-child {
          border-bottom: 0;
        }

        .rank-badge {
          width: 27px;
          height: 27px;
          border-radius: 50%;
          display: grid;
          place-items: center;
          background: #f1f3f6;
          color: #475467;
          font-size: 12px;
          font-weight: 800;
        }

        .mini-partner-main {
          min-width: 0;
        }

        .mini-partner-main strong,
        .mini-partner-main small {
          display: block;
        }

        .mini-partner-main strong {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .mini-partner-main small {
          color: #98a2b3;
          margin-top: 3px;
        }

        .mini-partner-money {
          font-size: 13px;
          font-weight: 800;
        }

        .ledger-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 10px;
        }

        .ledger-grid > div {
          padding: 14px;
          border: 1px solid #e8ecf1;
          border-radius: 12px;
          background: #fafbfc;
        }

        .ledger-grid strong {
          display: block;
          margin: 5px 0 2px;
          font-size: 20px;
        }

        .ledger-grid small {
          color: #98a2b3;
        }

        .summary-strip {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 10px;
          margin-bottom: 18px;
        }

        .summary-strip > div {
          padding: 12px 14px;
          background: #f8fafc;
          border: 1px solid #e8ecf1;
          border-radius: 11px;
        }

        .summary-strip span {
          display: block;
          color: #667085;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .summary-strip strong {
          display: block;
          font-size: 21px;
          margin-top: 3px;
        }

        .inline-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }

        .metric-chip {
          padding: 8px 11px;
          border-radius: 999px;
          background: #f8fafc;
          border: 1px solid #e6eaf0;
        }

        .metric-chip span {
          color: #667085;
          font-size: 11px;
          margin-right: 6px;
        }

        .metric-chip strong {
          font-size: 12px;
        }

        .commission-summary {
          display: flex;
          flex-wrap: wrap;
          gap: 14px;
          justify-content: flex-end;
        }

        .commission-summary > div {
          text-align: right;
        }

        .commission-summary span {
          display: block;
          color: #98a2b3;
          font-size: 11px;
        }

        .commission-summary strong {
          display: block;
          margin-top: 3px;
          font-size: 15px;
        }

        .commission-filters {
          display: flex;
          gap: 7px;
          flex-wrap: wrap;
          margin: 0 0 18px;
        }

        .filter-pill {
          border: 1px solid #dfe4ea;
          background: #ffffff;
          color: #667085;
          border-radius: 999px;
          padding: 7px 11px;
          cursor: pointer;
          font-size: 12px;
          font-weight: 700;
        }

        .filter-pill.active {
          background: #111827;
          border-color: #111827;
          color: #ffffff;
        }

        .table-wrap {
          overflow-x: auto;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          min-width: 900px;
        }

        th,
        td {
          text-align: left;
          padding: 14px 12px;
          border-bottom: 1px solid #f0f1f3;
          font-size: 14px;
          vertical-align: middle;
        }

        th {
          color: #6b7280;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          white-space: nowrap;
        }

        td strong,
        td small {
          display: block;
        }

        td small {
          color: #6b7280;
          margin-top: 3px;
        }

        code {
          font-family: monospace;
          font-size: 12px;
          background: #f3f4f6;
          padding: 4px 6px;
          border-radius: 5px;
        }

        .status {
          display: inline-block;
          padding: 4px 8px;
          border-radius: 999px;
          background: #f3f4f6;
          font-size: 12px;
          text-transform: capitalize;
          white-space: nowrap;
        }

        .status.success {
          background: #ecfdf3;
          color: #047857;
        }

        .status.warning {
          background: #fffbeb;
          color: #b45309;
        }

        .status.danger {
          background: #fef2f2;
          color: #b91c1c;
        }

        .action-button {
          border: 0;
          border-radius: 8px;
          padding: 8px 11px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
          transition:
            transform 0.16s ease,
            box-shadow 0.16s ease;
        }

        .action-button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .connection-status {
          display: inline-block;
          font-size: 12px;
          font-weight: 700;
          white-space: nowrap;
        }

        .connection-status.connected {
          color: #047857;
        }

        .connect-button {
          background: #eef2ff;
          color: #4338ca;
        }

        .connect-button:hover:not(:disabled) {
          background: #e0e7ff;
        }

        .danger-button {
          background: #fef2f2;
          color: #b91c1c;
        }

        .danger-button:hover:not(:disabled) {
          background: #fee2e2;
        }

        .activate-button {
          background: #ecfdf3;
          color: #047857;
        }

        .activate-button:hover:not(:disabled) {
          background: #d1fae5;
        }

        .empty-state {
          padding: 50px 20px;
          text-align: center;
          color: #6b7280;
          border: 1px dashed #d1d5db;
          border-radius: 10px;
        }

        .small-empty {
          padding: 34px 18px;
        }

        .admin-error {
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: #fef2f2;
          color: #b91c1c;
          border: 1px solid #fecaca;
          padding: 12px 16px;
          border-radius: 10px;
          margin-bottom: 18px;
        }

        .admin-error button {
          border: 0;
          background: transparent;
          font-size: 20px;
          cursor: pointer;
        }

        .admin-loading {
          min-height: 80vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
          color: #6b7280;
        }

        .admin-loading small {
          color: #98a2b3;
        }

        .admin-spinner {
          width: 28px;
          height: 28px;
          border: 3px solid #e5e7eb;
          border-top-color: #111827;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        .modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(17, 24, 39, 0.48);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          z-index: 100;
        }

        .admin-modal {
          width: 100%;
          max-width: 520px;
          background: #ffffff;
          border-radius: 16px;
          padding: 24px;
          box-shadow: 0 24px 80px rgba(0, 0, 0, 0.2);
        }

        .modal-header {
          display: flex;
          justify-content: space-between;
          gap: 20px;
          margin-bottom: 22px;
        }

        .modal-header h2 {
          margin: 6px 0 0;
        }

        .modal-header p {
          margin: 5px 0 0;
          color: #6b7280;
          font-size: 14px;
          line-height: 1.45;
        }

        .modal-close {
          align-self: flex-start;
          border: 0;
          background: transparent;
          font-size: 26px;
          line-height: 1;
          cursor: pointer;
          color: #667085;
        }

        .partner-connect-info {
          display: grid;
          gap: 10px;
          margin-bottom: 20px;
          padding: 14px;
          background: #f9fafb;
          border: 1px solid #e5e7eb;
          border-radius: 11px;
        }

        .partner-connect-info div {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .partner-connect-info span {
          color: #6b7280;
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .partner-connect-info strong {
          font-size: 14px;
          color: #111827;
          word-break: break-word;
        }

        form {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        label {
          display: flex;
          flex-direction: column;
          gap: 7px;
          font-size: 13px;
          font-weight: 700;
        }

        input {
          padding: 11px 12px;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          font-size: 14px;
          outline: none;
        }

        input:focus {
          border-color: #111827;
          box-shadow: 0 0 0 3px rgba(17, 24, 39, 0.06);
        }

        input:disabled {
          background: #f8fafc;
        }

        label small {
          color: #6b7280;
          font-weight: 400;
          line-height: 1.4;
        }

        .form-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 14px;
        }

        .full-width {
          width: 100%;
        }

        @media (max-width: 1020px) {
          .hero-panel {
            grid-template-columns: 1fr;
          }

          .admin-stats {
            grid-template-columns: repeat(2, 1fr);
          }

          .dashboard-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 760px) {
          .admin-page {
            padding: 24px 14px 40px;
          }

          .admin-header {
            flex-direction: column;
          }

          .admin-header h1 {
            font-size: 31px;
          }

          .header-actions {
            width: 100%;
          }

          .admin-signout,
          .refresh-button {
            flex: 1;
          }

          .admin-stats {
            grid-template-columns: 1fr;
          }

          .summary-strip {
            grid-template-columns: repeat(2, 1fr);
          }

          .section-heading {
            flex-direction: column;
          }

          .commission-summary {
            width: 100%;
            justify-content: flex-start;
          }

          .commission-summary > div {
            text-align: left;
          }

          .form-row {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 480px) {
          .funnel-row {
            grid-template-columns: 72px 42px 1fr;
          }

          .summary-strip {
            grid-template-columns: 1fr 1fr;
          }

          .funnel-summary,
          .ledger-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </main>
  );
}
