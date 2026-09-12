import { NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;

  const code = requestUrl.searchParams.get("code");
  const referralCode =
    requestUrl.searchParams.get("ref")?.trim().toUpperCase() || "";

  // If Supabase did not return an auth code, send the user back to login.
  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  const response = NextResponse.redirect(`${origin}/dashboard`);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error("Missing Supabase frontend environment variables");
    return NextResponse.redirect(
      `${origin}/login?error=configuration_error`
    );
  }

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        get(name: string) {
          return request.headers
            .get("cookie")
            ?.split("; ")
            .find((cookie) => cookie.startsWith(`${name}=`))
            ?.split("=")
            .slice(1)
            .join("=");
        },

        set(name: string, value: string, options: CookieOptions) {
          response.cookies.set({
            name,
            value,
            ...options,
          });
        },

        remove(name: string, options: CookieOptions) {
          response.cookies.set({
            name,
            value: "",
            ...options,
          });
        },
      },
    }
  );

  try {
    // Exchange the OAuth/email callback code for a real Supabase session.
    const { data, error } =
      await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.session) {
      console.error("Auth code exchange failed:", error);
      return NextResponse.redirect(
        `${origin}/login?error=auth_callback_failed`
      );
    }

    const user = data.session.user;

    // Referral attribution is best-effort.
    // Authentication should still succeed even if referral attribution fails.
    if (referralCode) {
      try {
        const referralResponse = await fetch(
          `${API_URL}/referrals/attribute`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${data.session.access_token}`,
            },
            body: JSON.stringify({
              referral_code: referralCode,
            }),
            cache: "no-store",
          }
        );

        if (!referralResponse.ok) {
          const errorText = await referralResponse.text();
          console.error(
            "Referral attribution failed:",
            referralResponse.status,
            errorText
          );
        } else {
          console.log(
            `Referral attributed: ${referralCode} -> ${user.id}`
          );
        }
      } catch (err) {
        console.error("Referral attribution request failed:", err);
      }
    }

    return response;
  } catch (err) {
    console.error("Auth callback failed:", err);

    return NextResponse.redirect(
      `${origin}/login?error=auth_callback_failed`
    );
  }
}
