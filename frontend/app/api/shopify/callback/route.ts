import crypto from "crypto";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function encodeRFC3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function verifyShopifyHmac(
  searchParams: URLSearchParams,
  secret: string,
): boolean {
  const receivedHmac = searchParams.get("hmac");
  if (!receivedHmac) return false;

  const message = [...searchParams.entries()]
    .filter(([key]) => key !== "hmac" && key !== "signature")
    .sort(([a], [b]) => {
      const keyCompare = a.localeCompare(b);
      return keyCompare !== 0 ? keyCompare : 0;
    })
    .map(
      ([key, value]) =>
        `${encodeRFC3986(key)}=${encodeRFC3986(value)}`,
    )
    .join("&");

  const digest = crypto
    .createHmac("sha256", secret)
    .update(message, "utf8")
    .digest("hex");

  try {
    const expected = Buffer.from(digest, "utf8");
    const actual = Buffer.from(receivedHmac, "utf8");

    if (expected.length !== actual.length) {
      return false;
    }

    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

async function createSupabaseServerClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase server configuration is missing.");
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
          }[],
        ) {
          for (const {
            name,
            value,
            options,
          } of cookiesToSet) {
            cookieStore.set({
              name,
              value,
              ...options,
            });
          }
        },
      },
    },
  );

  return {
    supabase,
    cookieStore,
  };
}

async function getProductAccess(
  apiBase: string,
  accessToken: string,
) {
  const response = await fetch(
    `${apiBase}/billing/usage`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    },
  );

  if (!response.ok) {
    throw new Error(
      `Unable to verify account access (${response.status})`,
    );
  }

  return response.json();
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);

  const code = searchParams.get("code");
  const shop = (
    searchParams.get("shop") || ""
  )
    .trim()
    .toLowerCase();
  const state = searchParams.get("state");

  if (!code || !shop || !state) {
    return NextResponse.redirect(
      `${origin}/dashboard?error=missing_params`,
    );
  }

  if (!shop.endsWith(".myshopify.com")) {
    return NextResponse.redirect(
      `${origin}/dashboard?error=invalid_shop`,
    );
  }

  const shopifySecret =
    process.env.SHOPIFY_API_SECRET;
  const shopifyKey =
    process.env.SHOPIFY_API_KEY;
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseServiceRole =
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  const apiBase = (
    process.env.NEXT_PUBLIC_API_URL ||
    "https://api.dataagentx.app"
  ).replace(/\/$/, "");

  if (
    !shopifySecret ||
    !shopifyKey ||
    !supabaseUrl ||
    !supabaseAnonKey ||
    !supabaseServiceRole
  ) {
    return NextResponse.redirect(
      `${origin}/dashboard?error=missing_env`,
    );
  }

  if (
    !verifyShopifyHmac(
      searchParams,
      shopifySecret,
    )
  ) {
    console.error(
      "Shopify callback HMAC verification failed.",
    );

    return NextResponse.redirect(
      `${origin}/dashboard?error=invalid_hmac`,
    );
  }

  const {
    supabase,
    cookieStore,
  } = await createSupabaseServerClient();

  // State is now an opaque random value. Never parse a user ID
  // from it.
  const expectedState =
    cookieStore.get(
      "shopify_oauth_state",
    )?.value || "";

  const expectedShop =
    cookieStore.get(
      "shopify_oauth_shop",
    )?.value || "";

  if (
    !expectedState ||
    expectedState !== state ||
    expectedShop !== shop
  ) {
    return NextResponse.redirect(
      `${origin}/dashboard?error=invalid_state`,
    );
  }

  // The callback must belong to the currently authenticated
  // Supabase user. Do not fall back to a client-controlled
  // identity cookie.
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return NextResponse.redirect(
      `${origin}/login?error=unauthorized`,
    );
  }

  const userId = user.id;

  const storedUserId =
    cookieStore.get(
      "shopify_user_id",
    )?.value || "";

  if (
    !storedUserId ||
    storedUserId !== userId
  ) {
    return NextResponse.redirect(
      `${origin}/dashboard?error=invalid_state`,
    );
  }

  let sessionAccessToken = "";

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    sessionAccessToken =
      session?.access_token || "";
  } catch (error) {
    console.error(
      "Failed to resolve Supabase access token:",
      error,
    );
  }

  if (!sessionAccessToken) {
    return NextResponse.redirect(
      `${origin}/login?error=unauthorized`,
    );
  }

  // Enforce the same authoritative backend access decision
  // before exchanging/saving the Shopify token.
  try {
    const access = await getProductAccess(
      apiBase,
      sessionAccessToken,
    );

    if (
      access?.product_locked === true ||
      access?.trial_expired === true
    ) {
      return NextResponse.redirect(
        `${origin}/dashboard?error=trial_expired`,
      );
    }
  } catch (error) {
    console.error(
      "Shopify callback access verification failed:",
      error,
    );

    // Fail closed: do not connect Shopify if account access
    // cannot be verified.
    return NextResponse.redirect(
      `${origin}/dashboard?error=access_verification_failed`,
    );
  }

  try {
    // Exchange Shopify authorization code for access token.
    const tokenRes = await fetch(
      `https://${shop}/admin/oauth/access_token`,
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/json",
        },
        body: JSON.stringify({
          client_id: shopifyKey,
          client_secret: shopifySecret,
          code,
        }),
        cache: "no-store",
      },
    );

    if (!tokenRes.ok) {
      console.error(
        "Shopify token exchange failed:",
        await tokenRes.text(),
      );

      return NextResponse.redirect(
        `${origin}/dashboard?error=token_exchange_failed`,
      );
    }

    const tokenData =
      await tokenRes.json();

    const accessToken =
      tokenData?.access_token;

    if (!accessToken) {
      return NextResponse.redirect(
        `${origin}/dashboard?error=missing_access_token`,
      );
    }

    // Re-check access immediately before persisting the token.
    try {
      const access =
        await getProductAccess(
          apiBase,
          sessionAccessToken,
        );

      if (
        access?.product_locked === true ||
        access?.trial_expired === true
      ) {
        return NextResponse.redirect(
          `${origin}/dashboard?error=trial_expired`,
        );
      }
    } catch (error) {
      console.error(
        "Final Shopify access verification failed:",
        error,
      );

      return NextResponse.redirect(
        `${origin}/dashboard?error=access_verification_failed`,
      );
    }

    // Save the connection using the verified authenticated user.
    const adminSupabase =
      createClient(
        supabaseUrl,
        supabaseServiceRole,
      );

    const {
      error: upsertError,
    } = await adminSupabase
      .from("shopify_connections")
      .upsert(
        [
          {
            user_id: userId,
            shop,
            access_token: accessToken,
            sync_enabled: true,
            updated_at:
              new Date().toISOString(),
            last_sync_at: null,
          },
        ],
        {
          onConflict: "shop",
        },
      );

    if (upsertError) {
      console.error(
        "Shopify connection save failed:",
        upsertError,
      );

      return NextResponse.redirect(
        `${origin}/dashboard?error=save_failed`,
      );
    }

    // Clear one-time OAuth state cookies.
    const clearCookie = {
      maxAge: 0,
      path: "/",
    };

    cookieStore.set(
      "shopify_oauth_state",
      "",
      clearCookie,
    );
    cookieStore.set(
      "shopify_oauth_shop",
      "",
      clearCookie,
    );
    cookieStore.set(
      "shopify_user_id",
      "",
      clearCookie,
    );

    return NextResponse.redirect(
      `${origin}/dashboard?connected=true&shop=${encodeURIComponent(
        shop,
      )}`,
    );
  } catch (error) {
    console.error(
      "Shopify callback error:",
      error,
    );

    return NextResponse.redirect(
      `${origin}/dashboard?error=callback_failed`,
    );
  }
}
