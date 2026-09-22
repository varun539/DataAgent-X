"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
).replace(/\/$/, "");

async function resolvePostLoginRoute(accessToken: string): Promise<string> {
  try {
    const adminResponse = await fetch(`${API_BASE}/billing/admin/metrics`, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (adminResponse.ok) return "/admin";
    if (adminResponse.status === 401) return "/login";
    if (adminResponse.status !== 403) return "/dashboard";

    const partnerResponse = await fetch(`${API_BASE}/referrals/partner/me`, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (partnerResponse.ok) return "/partner";
    if (partnerResponse.status === 401) return "/login";

    // 403/404 means this authenticated user is not an active partner.
    // Any other failure fails safely to the normal customer surface.
    return "/dashboard";
  } catch {
    // Do not guess privileged roles when role detection is unavailable.
    return "/dashboard";
  }
}

export default function PostLoginRouter() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (pathname !== "/login") return;

    let mounted = true;
    let redirecting = false;

    const routeAuthenticatedUser = async (accessToken: string) => {
      if (!mounted || redirecting) return;
      redirecting = true;

      const destination = await resolvePostLoginRoute(accessToken);

      if (mounted) {
        router.replace(destination);
      }
    };

    const checkExistingSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        await routeAuthenticatedUser(session.access_token);
      }
    };

    void checkExistingSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        (event === "SIGNED_IN" || event === "INITIAL_SESSION") &&
        session?.access_token
      ) {
        void routeAuthenticatedUser(session.access_token);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  return null;
}
