"use client";

import { Crown } from "lucide-react";
import LockedFeature from "@/components/LockedFeature";
import ProvenanceTag from "@/components/ui/ProvenanceTag";

interface VipCustomer {
  id: string;
  orders?: number;
  total_spend?: number;
}

interface VipCustomersProps {
  customers: VipCustomer[];
  plan?: string;
  onUpgradeClick?: () => void;
  /** Currency symbol from the report. Defaults to "$" when not provided. */
  currency?: string;
}

function getSpend(value: number | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function formatSpend(value: number | null, currency: string): string {
  if (value === null) return "—";

  const formatted = Math.abs(value).toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });

  // Put the minus sign before the currency symbol for negative net spend.
  return `${value < 0 ? "-" : ""}${currency}${formatted}`;
}

function formatOrders(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "Order count unavailable";
  }

  const count = Math.floor(value);
  return `${count.toLocaleString()} ${count === 1 ? "order" : "orders"}`;
}

function VipList({
  customers,
  currency = "$",
  sample = false,
}: {
  customers: VipCustomer[];
  currency?: string;
  sample?: boolean;
}) {
  // Keep the backend's ranking order. Bars compare spend only within this list.
  const safeCustomers = Array.isArray(customers) ? customers : [];
  const spends = safeCustomers.map((customer) => getSpend(customer.total_spend));
  const maxSpend = Math.max(0, ...spends.map((spend) => (spend === null ? 0 : spend)));

  return (
    <section
      aria-label="VIP customers"
      className="rounded-2xl border border-amber-400/15 bg-[#0E1424] p-6"
    >
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Crown size={18} className="text-amber-300" aria-hidden="true" />
        <h3 className="text-lg font-bold text-white">VIP customers</h3>
        {sample ? <ProvenanceTag kind="sample" /> : <ProvenanceTag kind="rule" />}
        {safeCustomers.length > 0 && (
          <span className="ml-auto text-sm tabular-nums text-slate-400">
            {safeCustomers.length} listed
          </span>
        )}
      </div>

      {safeCustomers.length > 0 ? (
        <ol className="max-h-[440px] space-y-2 overflow-y-auto pr-1">
          {safeCustomers.map((customer, index) => {
            const spend = getSpend(customer.total_spend);
            const positiveSpend = spend === null ? 0 : Math.max(0, spend);
            const width =
              maxSpend > 0
                ? Math.min(100, Math.max(0, (positiveSpend / maxSpend) * 100))
                : 0;
            const customerId = String(customer.id || "").trim() || "Customer";

            return (
              <li
                key={`${customerId}-${index}`}
                className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3"
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                    index === 0
                      ? "bg-amber-400/20 text-amber-200"
                      : "bg-white/[0.05] text-slate-400"
                  }`}
                >
                  <span aria-hidden="true">{index + 1}</span>
                  <span className="sr-only">Rank {index + 1}</span>
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{customerId}</p>
                  <p className="text-xs text-slate-500">{formatOrders(customer.orders)}</p>
                  <div
                    className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-amber-400/70"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>

                <div className="ml-2 shrink-0 text-right">
                  <p className="text-sm font-extrabold tabular-nums text-amber-200">
                    {formatSpend(spend, currency)}
                  </p>
                  <p className="text-[11px] text-slate-500">Lifetime value</p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="py-8 text-center text-sm text-slate-500">
          No VIP customer data available yet
        </p>
      )}
    </section>
  );
}

export default function VipCustomers({
  customers,
  plan = "free",
  onUpgradeClick,
  currency = "$",
}: VipCustomersProps) {
  const normalizedPlan = String(plan).trim().toLowerCase();

  if (normalizedPlan === "free") {
    return (
      <LockedFeature
        title="VIP Customer Tracking"
        description="See your top buyers ranked by lifetime value and order frequency. Know exactly who to protect."
        requiredPlan="starter"
        onUpgrade={() => onUpgradeClick?.()}
      >
        <VipList
          sample
          currency={currency}
          customers={[
            { id: "CUST_0090", orders: 11, total_spend: 335044 },
            { id: "CUST_0016", orders: 10, total_spend: 327372 },
            { id: "CUST_0099", orders: 12, total_spend: 312387 },
          ]}
        />
      </LockedFeature>
    );
  }

  return <VipList customers={customers} currency={currency} />;
}
