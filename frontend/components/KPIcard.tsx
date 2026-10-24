"use client";

import type { LucideIcon } from "lucide-react";

export default function KPIcard({
  label,
  value,
  prefix = "",
  suffix = "",
  icon: Icon,
  color,
  sublabel,
}: {
  label: string;
  value: string | number;
  prefix?: string;
  suffix?: string;
  icon: LucideIcon;
  color: string;
  sublabel?: string;
}) {
  return (
    <div className="
      bg-white/[0.03]
      border border-white/[0.06]
      rounded-2xl
      p-6
      min-h-[180px]
      flex
      flex-col
      justify-between
    ">
      <div className="flex items-center justify-between mb-4">
        <Icon size={20} className={color} />
      </div>

      <div>
        <p className="
          text-[10px]
          uppercase
          tracking-widest
          text-slate-500
          font-bold
        ">
          {label}
        </p>

        <h3 className="
          text-3xl
          font-black
          text-white
          mt-2
        ">
          {prefix}
          {typeof value === "number"
            ? value.toLocaleString()
            : value}
          {suffix}
        </h3>

        {sublabel && (
          <p className="
            text-xs
            text-slate-500
            mt-2
          ">
            {sublabel}
          </p>
        )}
      </div>
    </div>
  );
}