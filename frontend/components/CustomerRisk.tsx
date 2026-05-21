"use client";

import { AlertTriangle } from "lucide-react";

interface RiskCustomer {
  id: string;
  score: number;
  reason?: string;
  inactive_days?: number;
}

export default function CustomerRisk({
  customers,
}: {
  customers: RiskCustomer[];
}) {

  return (

    <div
      className="
      bg-white/[0.03]
      border border-red-500/10
      rounded-2xl
      p-6
    "
    >

      <div className="flex items-center gap-2 mb-6">

        <AlertTriangle
          size={18}
          className="text-red-400"
        />

        <h3 className="text-lg font-bold text-white">
          At-Risk Customers
        </h3>

        <span className="ml-auto text-xs text-slate-500">

          {customers?.length || 0} flagged

        </span>

      </div>

      <div className="space-y-2">

        {customers?.length > 0 ? (

          customers.map((c, i) => (

            <div
              key={i}
              className="
                flex
                items-center
                justify-between
                p-3
                rounded-xl
                bg-white/[0.02]
                border border-white/[0.05]
              "
            >

              <div className="min-w-0">

                <p className="
                  text-sm
                  font-medium
                  text-white
                  truncate
                ">

                  {c.id}

                </p>

                <p className="
                  text-[10px]
                  text-slate-500
                  break-words
                  overflow-hidden
                ">

                  {c.reason ||
                    "Low engagement"}

                  {typeof c.inactive_days ===
                  "number"
                    ? ` • Inactive ${c.inactive_days} days`
                    : ""}

                </p>

              </div>

              <div className="
                text-right
                shrink-0
                ml-4
              ">

                <p className="
                  text-sm
                  font-black
                  text-red-400
                ">

                  {Math.round(
                    c.score * 100
                  )}
                  %

                </p>

                <p className="
                  text-[9px]
                  text-slate-600
                  uppercase
                  font-bold
                ">

                  Risk

                </p>

              </div>

            </div>
          ))

        ) : (

          <p className="
            text-sm
            text-slate-600
            text-center
            py-8
          ">

            No high-risk customers detected

          </p>
        )}

      </div>

    </div>
  );
}