import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
).replace(/\/$/, "");

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;

  const code = requestUrl.searchParams.get("code");

  const referralCode =
    requestUrl.searchParams.get("ref")?.trim().toUpperCase() || "";

  if (!code) {
    return NextResponse.redirect(
      `${origin}/login?error=auth_callback_failed`
    );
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

  const cookieStore = await cookies();

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },

        setAll(
          cookiesToSet: {
            name: string;
            value: string;
            options: CookieOptions;
          }[]
        ) {
          try {
            cookiesToSet.forEach(
              ({ name, value, options }) => {
                response.cookies.set({
                  name,
                  value,
                  ...options,
                });
              }
            );
          } catch (error) {
            console.error(
              "Failed to set Supabase auth cookies:",
              error
            );
          }
        },
      },
    }
  );

  try {
    const { data, error } =
      await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.session) {
      console.error("Auth code exchange failed:", error);

      return NextResponse.redirect(
        `${origin}/login?error=auth_callback_failed`
      );
    }

    const user = data.session.user;

    console.log(
      `Supabase authentication successful for user: ${user.id}`
    );

    if (referralCode) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);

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
            signal: controller.signal,
            cache: "no-store",
          }
        ).finally(() => clearTimeout(timeoutId));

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
      } catch (error) {
        console.error(
          "Referral attribution request failed:",
          error
        );
      }
    }

    return response;
  } catch (error) {
    console.error("Auth callback failed:", error);

    return NextResponse.redirect(
      `${origin}/login?error=auth_callback_failed`
    );
  }
}
