"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
).replace(/\/$/, "");

type GateState = "checking" | "allowed" | "unauthenticated" | "forbidden";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<GateState>("checking");

  useEffect(() => {
    let mounted = true;

    const verifyAdmin = async () => {
      setState("checking");

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        if (mounted) {
          setState("unauthenticated");
          router.replace("/login");
        }
        return;
      }

      try {
        const response = await fetch(`${API_BASE}/billing/admin/metrics`, {
          cache: "no-store",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
        });

        if (!mounted) return;

        if (response.status === 401) {
          setState("unauthenticated");
          router.replace("/login");
          return;
        }

        if (response.status === 403) {
          setState("forbidden");
          return;
        }

        if (!response.ok) {
          setState("forbidden");
          return;
        }

        setState("allowed");
      } catch {
        if (mounted) setState("forbidden");
      }
    };

    void verifyAdmin();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === "SIGNED_OUT" || !session?.access_token) {
        setState("unauthenticated");
        router.replace("/login");
        return;
      }

      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        void verifyAdmin();
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [router]);

  if (state === "allowed") return <>{children}</>;

  if (state === "forbidden") {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#060810] px-6 text-white">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-black">Admin access required</h1>
          <p className="mt-3 text-sm text-slate-400">
            Your authenticated account is not authorized to access this area.
          </p>
          <button
            className="mt-6 rounded-xl bg-white px-5 py-3 text-sm font-black text-black"
            onClick={() => router.replace("/dashboard")}
          >
            Back to dashboard
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#060810] text-slate-400">
      Checking access…
    </main>
  );
}
