"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
).replace(/\/$/, "");

const ROLE_CHECK_TIMEOUT_MS = 8000;

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();

  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function resolvePostLoginRoute(
  accessToken: string
): Promise<string> {
  try {
    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    };

    const adminResponse = await fetchWithTimeout(
      `${API_BASE}/billing/admin/metrics`,
      {
        cache: "no-store",
        headers,
      },
      ROLE_CHECK_TIMEOUT_MS
    );

    if (adminResponse.ok) {
      return "/admin";
    }

    if (adminResponse.status === 401) {
      return "/login";
    }

    if (adminResponse.status !== 403) {
      return "/dashboard";
    }

    const partnerResponse = await fetchWithTimeout(
      `${API_BASE}/referrals/partner/me`,
      {
        cache: "no-store",
        headers,
      },
      ROLE_CHECK_TIMEOUT_MS
    );

    if (partnerResponse.ok) {
      return "/partner";
    }

    if (partnerResponse.status === 401) {
      return "/login";
    }

    // 403/404 or any other non-success response means
    // this authenticated user should use the normal
    // customer surface.
    return "/dashboard";
  } catch {
    // Never grant a privileged destination when role
    // detection is unavailable or times out.
    return "/dashboard";
  }
}

export default function PostLoginRouter() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (pathname !== "/login") {
      return;
    }

    let mounted = true;
    let redirecting = false;

    const routeAuthenticatedUser = async (
      accessToken: string
    ) => {
      if (!mounted || redirecting) {
        return;
      }

      redirecting = true;

      const destination =
        await resolvePostLoginRoute(accessToken);

      if (mounted) {
        router.replace(destination);
      }
    };

    const checkExistingSession = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.access_token) {
          await routeAuthenticatedUser(
            session.access_token
          );
        }
      } catch {
        // Stay on the login page when session lookup fails.
      }
    };

    void checkExistingSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (
          (event === "SIGNED_IN" ||
            event === "INITIAL_SESSION") &&
          session?.access_token
        ) {
          void routeAuthenticatedUser(
            session.access_token
          );
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  return null;
}
