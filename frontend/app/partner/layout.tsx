"use client";

import {
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ||
  "https://api.dataagentx.app"
).replace(/\/$/, "");

const PARTNER_CHECK_TIMEOUT_MS = 8000;

type GateState =
  | "checking"
  | "allowed"
  | "unauthenticated"
  | "forbidden";

export default function PartnerLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const [state, setState] =
    useState<GateState>("checking");

  useEffect(() => {
    let mounted = true;
    let verificationInFlight = false;

    const verifyPartner = async () => {
      if (!mounted || verificationInFlight) {
        return;
      }

      verificationInFlight = true;

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!mounted) return;

        if (!session?.access_token) {
          setState("unauthenticated");
          router.replace("/login");
          return;
        }

        const controller = new AbortController();

        const timeoutId = setTimeout(() => {
          controller.abort();
        }, PARTNER_CHECK_TIMEOUT_MS);

        try {
          const response = await fetch(
            `${API_BASE}/referrals/partner/me`,
            {
              cache: "no-store",
              headers: {
                Accept: "application/json",
                Authorization: `Bearer ${session.access_token}`,
              },
              signal: controller.signal,
            }
          );

          if (!mounted) return;

          if (response.status === 401) {
            setState("unauthenticated");
            router.replace("/login");
            return;
          }

          if (
            response.status === 403 ||
            response.status === 404
          ) {
            setState("forbidden");
            return;
          }

          if (!response.ok) {
            setState("forbidden");
            return;
          }

          setState("allowed");
        } finally {
          clearTimeout(timeoutId);
        }
      } catch {
        if (mounted) {
          // Fail closed when partner verification is
          // unavailable or times out.
          setState("forbidden");
        }
      } finally {
        verificationInFlight = false;
      }
    };

    void verifyPartner();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mounted) return;

        if (event === "SIGNED_OUT") {
          setState("unauthenticated");
          router.replace("/login");
          return;
        }

        if (
          event === "SIGNED_IN" &&
          session?.access_token
        ) {
          void verifyPartner();
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [router]);

  if (state === "allowed") {
    return <>{children}</>;
  }

  if (state === "forbidden") {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#060810] px-6 text-white">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-black">
            Partner access required
          </h1>

          <p className="mt-3 text-sm text-slate-400">
            No active partner account is connected to
            your authenticated user.
          </p>

          <button
            className="mt-6 rounded-xl bg-white px-5 py-3 text-sm font-black text-black"
            onClick={() =>
              router.replace("/dashboard")
            }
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
