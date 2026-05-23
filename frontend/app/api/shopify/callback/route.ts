import crypto from "crypto";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function verifyShopifyHmac(searchParams: URLSearchParams, secret: string) {
  const hmac = searchParams.get("hmac");
  if (!hmac) return false;

  const message = [...searchParams.entries()]
    .filter(([key]) => key !== "hmac" && key !== "signature")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  const digest = crypto
    .createHmac("sha256", secret)
    .update(message)
    .digest("hex");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(digest, "utf8"),
      Buffer.from(hmac, "utf8")
    );
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);

  const code  = searchParams.get("code");
  const shop  = (searchParams.get("shop") || "").trim().toLowerCase();
  const state = searchParams.get("state");

  if (!code || !shop || !state) {
    return NextResponse.redirect(`${origin}/dashboard?error=missing_params`);
  }

  const shopifySecret       = process.env.SHOPIFY_API_SECRET;
  const shopifyKey          = process.env.SHOPIFY_API_KEY;
  const supabaseUrl         = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey     = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!shopifySecret || !shopifyKey || !supabaseUrl || !supabaseAnonKey || !supabaseServiceRole) {
    const missing = [
      !shopifySecret       && "SHOPIFY_API_SECRET",
      !shopifyKey          && "SHOPIFY_API_KEY",
      !supabaseUrl         && "SUPABASE_URL",
      !supabaseAnonKey     && "SUPABASE_ANON_KEY",
      !supabaseServiceRole && "SUPABASE_SERVICE_ROLE_KEY",
    ].filter(Boolean).join(",");
    return NextResponse.redirect(`${origin}/dashboard?error=missing_env&missing=${missing}`);
  }

  // HMAC verification
  if (!verifyShopifyHmac(searchParams, shopifySecret)) {
    return NextResponse.redirect(`${origin}/dashboard?error=invalid_hmac`);
  }

  const cookieStore = await cookies();

  // State validation — state format is "nonce.userId"
  const expectedState = cookieStore.get("shopify_oauth_state")?.value;
  const expectedShop  = cookieStore.get("shopify_oauth_shop")?.value;

  const [incomingNonce, userIdFromState] = state.split(".");
  const expectedNonce = expectedState?.split(".")[0];

  if (!expectedNonce || expectedNonce !== incomingNonce || expectedShop !== shop) {
    return NextResponse.redirect(`${origin}/dashboard?error=invalid_state`);
  }

  // Get user_id — from state first, then session, then cookie
  let userId = userIdFromState || "";

  if (!userId) {
    try {
      const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
          get(name: string) { return cookieStore.get(name)?.value; },
          set(name: string, value: string, options: CookieOptions) {
            cookieStore.set({ name, value, ...options });
          },
          remove(name: string, options: CookieOptions) {
            cookieStore.set({ name, value: "", ...options });
          },
        },
      });
      const { data: { user } } = await supabase.auth.getUser();
      userId = user?.id || "";
    } catch (err) {
      console.error("Session fetch failed:", err);
    }
  }

  // Final fallback — cookie set during connect
  if (!userId) {
    userId = cookieStore.get("shopify_user_id")?.value || "";
  }

  if (!userId) {
    return NextResponse.redirect(`${origin}/login?error=unauthorized`);
  }

  try {
    // Exchange code for access token
    const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id:     shopifyKey,
        client_secret: shopifySecret,
        code,
      }),
    });

    if (!tokenRes.ok) {
      console.error("Token exchange failed:", await tokenRes.text());
      return NextResponse.redirect(`${origin}/dashboard?error=token_exchange_failed`);
    }

    const tokenData   = await tokenRes.json();
    const accessToken = tokenData.access_token;

    if (!accessToken) {
      return NextResponse.redirect(`${origin}/dashboard?error=missing_access_token`);
    }

    // Save to Supabase
    const adminSupabase = createClient(supabaseUrl, supabaseServiceRole);

    const { error: upsertError } = await adminSupabase
      .from("shopify_connections")
      .upsert(
        [{
          user_id:      userId,
          shop,
          access_token: accessToken,
          sync_enabled: true,
          updated_at:   new Date().toISOString(),
          last_sync_at: null,
        }],
        { onConflict: "shop" }
      );

    if (upsertError) {
      console.error("Supabase upsert failed:", upsertError);
      return NextResponse.redirect(`${origin}/dashboard?error=save_failed`);
    }

    // Clear cookies
    cookieStore.set("shopify_oauth_state", "", { maxAge: 0, path: "/" });
    cookieStore.set("shopify_oauth_shop",  "", { maxAge: 0, path: "/" });
    cookieStore.set("shopify_user_id",     "", { maxAge: 0, path: "/" });

    // Trigger auto-sync
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "https://dataagentx-backend.onrender.com";
      await fetch(`${apiUrl}/shopify/sync?shop=${encodeURIComponent(shop)}`, {
        method: "POST",
      });
    } catch (syncErr) {
      console.warn("Auto-sync trigger failed:", syncErr);
    }

    return NextResponse.redirect(
      `${origin}/dashboard?shopify_connected=true&shop=${encodeURIComponent(shop)}`
    );

  } catch (err) {
    console.error("Shopify Callback Error:", err);
    return NextResponse.redirect(`${origin}/dashboard?error=callback_failed`);
  }
}
