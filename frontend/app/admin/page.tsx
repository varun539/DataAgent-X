
"use client";

import { useEffect, useState } from "react";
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

export default function AdminPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [partners, setPartners] = useState<Partner[]>([]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [commissions, setCommissions] = useState<Commission[]>([]);

  const [activeTab, setActiveTab] = useState<
    "overview" | "partners" | "referrals" | "commissions"
  >("overview");

  const [showCreatePartner, setShowCreatePartner] = useState(false);

  const [partnerName, setPartnerName] = useState("");
  const [partnerEmail, setPartnerEmail] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [commissionPercentage, setCommissionPercentage] = useState("30");
  const [commissionDuration, setCommissionDuration] = useState("12");
  const [creatingPartner, setCreatingPartner] = useState(false);

  const [updatingPartnerId, setUpdatingPartnerId] = useState<string | null>(
    null
  );

  const [showConnectPartner, setShowConnectPartner] = useState(false);
  const [selectedPartner, setSelectedPartner] = useState<Partner | null>(null);
  const [partnerAccountEmail, setPartnerAccountEmail] = useState("");
  const [connectingPartner, setConnectingPartner] = useState(false);

  async function getAccessToken() {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      throw new Error("You are not logged in.");
    }

    return session.access_token;
  }

  async function apiRequest(endpoint: string, options: RequestInit = {}) {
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

  async function loadAdminData() {
    try {
      setLoading(true);
      setError("");

      const [partnersResponse, referralsResponse, commissionsResponse] =
        await Promise.all([
          apiRequest("/referrals/admin/partners"),
          apiRequest("/referrals/admin/referrals"),
          apiRequest("/referrals/admin/commissions"),
        ]);

      setPartners(partnersResponse.partners || []);
      setReferrals(referralsResponse.referrals || []);
      setCommissions(commissionsResponse.commissions || []);
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to load admin data."
      );
    } finally {
      setLoading(false);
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
          email: partnerEmail.trim(),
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

        await loadAdminData();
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

      await loadAdminData();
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

    const email = selectedPartner.email.trim().toLowerCase();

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
        await loadAdminData();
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

  const totalCommission = commissions.reduce(
    (sum, commission) => sum + Number(commission.amount || 0),
    0
  );

  const pendingCommission = commissions
    .filter((commission) => commission.status === "pending")
    .reduce(
      (sum, commission) => sum + Number(commission.amount || 0),
      0
    );

  const convertedReferrals = referrals.filter(
    (referral) => referral.status === "converted"
  ).length;

  function formatDate(date: string | null) {
    if (!date) return "—";

    return new Date(date).toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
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

  if (loading) {
    return (
      <main className="admin-page">
        <div className="admin-loading">
          <div className="admin-spinner" />
          <p>Loading DataAgent X Admin...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-header">
          <div>
            <p className="admin-eyebrow">DATAAGENT X</p>
            <h1>Partner Admin</h1>
            <p className="admin-subtitle">
              Manage partners, referrals and commissions.
            </p>
          </div>

          <button className="admin-signout" onClick={signOut}>
            Sign out
          </button>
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
          <button
            className={activeTab === "overview" ? "active" : ""}
            onClick={() => setActiveTab("overview")}
          >
            Overview
          </button>

          <button
            className={activeTab === "partners" ? "active" : ""}
            onClick={() => setActiveTab("partners")}
          >
            Partners
          </button>

          <button
            className={activeTab === "referrals" ? "active" : ""}
            onClick={() => setActiveTab("referrals")}
          >
            Referrals
          </button>

          <button
            className={activeTab === "commissions" ? "active" : ""}
            onClick={() => setActiveTab("commissions")}
          >
            Commissions
          </button>
        </nav>

        {activeTab === "overview" && (
          <section>
            <div className="admin-stats">
              <div className="stat-card">
                <span>Total Partners</span>
                <strong>{partners.length}</strong>
              </div>

              <div className="stat-card">
                <span>Total Referrals</span>
                <strong>{referrals.length}</strong>
              </div>

              <div className="stat-card">
                <span>Converted Customers</span>
                <strong>{convertedReferrals}</strong>
              </div>

              <div className="stat-card">
                <span>Total Commissions</span>
                <strong>${totalCommission.toFixed(2)}</strong>
              </div>

              <div className="stat-card">
                <span>Pending Commissions</span>
                <strong>${pendingCommission.toFixed(2)}</strong>
              </div>
            </div>

            <div className="admin-section">
              <div className="section-heading">
                <div>
                  <h2>Recent Commissions</h2>
                  <p>Latest referral earnings.</p>
                </div>

                <button
                  className="secondary-button"
                  onClick={() => setActiveTab("commissions")}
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
                        <th>Earned</th>
                      </tr>
                    </thead>

                    <tbody>
                      {commissions.slice(0, 10).map((commission) => {
                        const partner = partners.find(
                          (item) => item.id === commission.partner_id
                        );

                        return (
                          <tr key={commission.id}>
                            <td>
                              {partner?.name ||
                                commission.partner_id.slice(0, 8)}
                            </td>

                            <td>
                              {commission.currency}{" "}
                              {Number(commission.amount).toFixed(2)}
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
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === "partners" && (
          <section className="admin-section">
            <div className="section-heading">
              <div>
                <h2>Partners</h2>
                <p>Create and manage your referral partners.</p>
              </div>

              <button
                className="primary-button"
                onClick={() => setShowCreatePartner(true)}
              >
                + Add Partner
              </button>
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
                                onClick={() => openConnectPartner(partner)}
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
                <h2>Referrals</h2>
                <p>
                  Customer attribution and conversion tracking.
                </p>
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
                <h2>Commissions</h2>
                <p>
                  Track partner earnings and reversals.
                </p>
              </div>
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
                      <th>Rate</th>
                      <th>Payment</th>
                      <th>Status</th>
                      <th>Earned</th>
                    </tr>
                  </thead>

                  <tbody>
                    {commissions.map((commission) => {
                      const partner = partners.find(
                        (item) => item.id === commission.partner_id
                      );

                      return (
                        <tr key={commission.id}>
                          <td>
                            {partner?.name ||
                              commission.partner_id.slice(0, 8)}
                          </td>

                          <td>
                            {commission.currency}{" "}
                            {Number(commission.amount).toFixed(2)}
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
                  <h2>Connect Partner Account</h2>
                  <p>
                    Link the partner to their existing DataAgent X account.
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
                    The partner must already have a DataAgent X account
                    using this email address. The backend will verify the
                    account before connecting it.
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
                  <h2>Add Partner</h2>
                  <p>
                    Create a new referral partner and tracking code.
                  </p>
                </div>

                <button
                  className="modal-close"
                  onClick={() => setShowCreatePartner(false)}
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
                  />

                  <small>
                    Leave blank to generate one automatically.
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
          background: #f7f8fa;
          color: #111827;
          padding: 40px 24px;
        }

        .admin-shell {
          max-width: 1200px;
          margin: 0 auto;
        }

        .admin-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 20px;
          margin-bottom: 30px;
        }

        .admin-eyebrow {
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.12em;
          margin: 0 0 8px;
          opacity: 0.6;
        }

        .admin-header h1 {
          font-size: 34px;
          margin: 0;
        }

        .admin-subtitle {
          margin: 8px 0 0;
          color: #6b7280;
        }

        .admin-signout {
          padding: 10px 16px;
          border: 1px solid #d1d5db;
          background: white;
          border-radius: 8px;
          cursor: pointer;
        }

        .admin-tabs {
          display: flex;
          gap: 6px;
          border-bottom: 1px solid #e5e7eb;
          margin-bottom: 28px;
        }

        .admin-tabs button {
          border: 0;
          background: transparent;
          padding: 12px 16px;
          cursor: pointer;
          color: #6b7280;
          font-weight: 600;
        }

        .admin-tabs button.active {
          color: #111827;
          border-bottom: 2px solid #111827;
        }

        .admin-stats {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 16px;
          margin-bottom: 28px;
        }

        .stat-card {
          background: white;
          border: 1px solid #e5e7eb;
          border-radius: 12px;
          padding: 20px;
        }

        .stat-card span {
          display: block;
          color: #6b7280;
          font-size: 13px;
          margin-bottom: 10px;
        }

        .stat-card strong {
          font-size: 26px;
        }

        .admin-section {
          background: white;
          border: 1px solid #e5e7eb;
          border-radius: 12px;
          padding: 24px;
        }

        .section-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          margin-bottom: 20px;
        }

        .section-heading h2 {
          margin: 0;
          font-size: 20px;
        }

        .section-heading p {
          margin: 5px 0 0;
          color: #6b7280;
          font-size: 14px;
        }

        .primary-button,
        .secondary-button {
          border-radius: 8px;
          padding: 10px 16px;
          font-weight: 600;
          cursor: pointer;
          border: 1px solid #111827;
        }

        .primary-button {
          background: #111827;
          color: white;
        }

        .primary-button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .secondary-button {
          background: white;
          color: #111827;
        }

        .full-width {
          width: 100%;
          margin-top: 10px;
        }

        .table-wrap {
          overflow-x: auto;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          min-width: 850px;
        }

        th,
        td {
          text-align: left;
          padding: 14px 12px;
          border-bottom: 1px solid #f0f1f3;
          font-size: 14px;
        }

        th {
          color: #6b7280;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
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
          border-radius: 7px;
          padding: 8px 12px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
        }

        .action-button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .connection-status {
          display: inline-block;
          font-size: 12px;
          font-weight: 600;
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

        .admin-error {
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: #fef2f2;
          color: #b91c1c;
          border: 1px solid #fecaca;
          padding: 12px 16px;
          border-radius: 8px;
          margin-bottom: 20px;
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
          gap: 14px;
          color: #6b7280;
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
          background: rgba(0, 0, 0, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          z-index: 100;
        }

        .admin-modal {
          width: 100%;
          max-width: 500px;
          background: white;
          border-radius: 14px;
          padding: 24px;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
        }

        .modal-header {
          display: flex;
          justify-content: space-between;
          gap: 20px;
          margin-bottom: 22px;
        }

        .modal-header h2 {
          margin: 0;
        }

        .modal-header p {
          margin: 5px 0 0;
          color: #6b7280;
          font-size: 14px;
        }

        .modal-close {
          border: 0;
          background: transparent;
          font-size: 26px;
          cursor: pointer;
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
          font-weight: 600;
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
        }

        label small {
          color: #6b7280;
          font-weight: 400;
        }

        .form-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 14px;
        }

        .partner-connect-info {
          display: grid;
          gap: 12px;
          margin-bottom: 20px;
          padding: 14px;
          background: #f9fafb;
          border: 1px solid #e5e7eb;
          border-radius: 10px;
        }

        .partner-connect-info div {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .partner-connect-info span {
          color: #6b7280;
          font-size: 12px;
          font-weight: 500;
        }

        .partner-connect-info strong {
          font-size: 14px;
          color: #111827;
          word-break: break-word;
        }

        @media (max-width: 900px) {
          .admin-stats {
            grid-template-columns: repeat(2, 1fr);
          }
        }

        @media (max-width: 600px) {
          .admin-page {
            padding: 24px 14px;
          }

          .admin-header {
            flex-direction: column;
          }

          .admin-tabs {
            overflow-x: auto;
          }

          .admin-stats {
            grid-template-columns: 1fr;
          }

          .section-heading {
            align-items: flex-start;
            flex-direction: column;
          }

          .form-row {
            grid-template-columns: 1fr;
          }
        }
      `}
      </style>
    </main>
  );
}