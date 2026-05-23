import crypto from "crypto";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function verifyShopifyHmac(searchParams: URLSearchParams, secret: string) {
  const hmac = searchParams.get("hmac");
  if (!hmac) return false;

  // Shopify requires percent-encoding per RFC 3986
  const message = [...searchParams.entries()]
    .filter(([key]) => key !== "hmac" && key !== "signature")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");

  const digest = crypto
    .createHmac("sha256", secret)
    .update(message)
    .digest("hex");

  try {
    const digestBuffer = Buffer.from(digest, "hex");
    const hmacBuffer = Buffer.from(hmac, "hex");
    if (digestBuffer.length !== hmacBuffer.length) return false;
    return crypto.timingSafeEqual(digestBuffer, hmacBuffer);
  } catch {
    return false;
  }
}
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);

  const code = searchParams.get("code");
  const shop = (searchParams.get("shop") || "").trim().toLowerCase();
  const state = searchParams.get("state");

  if (!code || !shop || !state) {
    return NextResponse.redirect(`${origin}/dashboard?error=missing_params`);
  }

  const shopifySecret = process.env.SHOPIFY_API_SECRET;
  const shopifyKey = process.env.SHOPIFY_API_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (
    !shopifySecret ||
    !shopifyKey ||
    !supabaseUrl ||
    !supabaseAnonKey ||
    !supabaseServiceRole
  ) {
    return NextResponse.redirect(`${origin}/dashboard?error=missing_env`);
  }

  // if (!verifyShopifyHmac(searchParams, shopifySecret)) {
  //   return NextResponse.redirect(`${origin}/dashboard?error=invalid_hmac`);
  // }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("shopify_oauth_state")?.value;
  const expectedShop = cookieStore.get("shopify_oauth_shop")?.value;

  if (!expectedState || expectedState !== state || expectedShop !== shop) {
    return NextResponse.redirect(`${origin}/dashboard?error=invalid_state`);
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        cookieStore.set({ name, value, ...options });
      },
      remove(name: string, options: CookieOptions) {
        cookieStore.set({ name, value: "", ...options });
      },
    },
  });

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    
    let userId = user?.id;
    if (!userId) {
      userId = cookieStore.get("shopify_user_id")?.value;
    }
    if (!userId) {
      return NextResponse.redirect(`${origin}/login?error=unauthorized`);
    }

    const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: shopifyKey,
        client_secret: shopifySecret,
        code,
      }),
    });

    if (!tokenRes.ok) {
      const text = await tokenRes.text();
      console.error("Shopify token exchange failed:", text);
      return NextResponse.redirect(
        `${origin}/dashboard?error=token_exchange_failed`
      );
    }

    const tokenData = await tokenRes.json();
    const accessToken = tokenData.access_token;

    if (!accessToken) {
      return NextResponse.redirect(
        `${origin}/dashboard?error=missing_access_token`
      );
    }

    const adminSupabase = createClient(supabaseUrl, supabaseServiceRole);

    const { error: upsertError } = await adminSupabase
      .from("shopify_connections")
      .upsert(
        [
          {
            user_id: userId,,
            shop,
            access_token: accessToken,
            sync_enabled: true,
            updated_at: new Date().toISOString(),
            last_sync_at: null,
          },
        ],
        { onConflict: "shop" }
      );

    if (upsertError) {
      console.error("Supabase upsert failed:", upsertError);
      return NextResponse.redirect(`${origin}/dashboard?error=save_failed`);
    }

    cookieStore.set("shopify_oauth_state", "", { maxAge: 0, path: "/" });
    cookieStore.set("shopify_oauth_shop", "", { maxAge: 0, path: "/" });

    return NextResponse.redirect(
      `${origin}/dashboard?shopify_connected=true&shop=${encodeURIComponent(shop)}`
    );
  } catch (err) {
    console.error("Shopify Callback Error:", err);
    return NextResponse.redirect(`${origin}/dashboard?error=callback_failed`);
  }
}
cookieStore.set("shopify_user_id", "", { maxAge: 0, path: "/" });
