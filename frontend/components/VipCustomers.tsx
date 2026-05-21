"use client";

import { Crown } from "lucide-react";

interface VipCustomer {
  id: string;
  orders?: number;
  total_spend?: number;
}

export default function VipCustomers({
  customers,
}: {
  customers: VipCustomer[];
}) {

  return (

    <div
      className="
      bg-white/[0.03]
      border border-emerald-500/10
      rounded-2xl
      p-6
    "
    >

      <div className="flex items-center gap-2 mb-6">

        <Crown
          size={18}
          className="text-emerald-400"
        />

        <h3 className="text-lg font-bold text-white">
          VIP Customers
        </h3>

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
                ">

                  {c.orders || 1} orders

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
                  text-emerald-400
                ">

                  ₹
                  {Number(
                    c.total_spend || 0
                  ).toLocaleString()}

                </p>

                <p className="
                  text-[9px]
                  text-slate-600
                  uppercase
                  font-bold
                ">

                  LTV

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

            No VIP data available

          </p>
        )}

      </div>

    </div>
  );
}