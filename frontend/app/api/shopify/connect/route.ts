import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const shop = (url.searchParams.get("shop") || "").trim().toLowerCase();

  if (!shop) {
    return NextResponse.json(
      { error: "Missing shop parameter." },
      { status: 400 }
    );
  }

  if (!shop.endsWith(".myshopify.com")) {
    return NextResponse.json(
      { error: "Invalid Shopify domain. Use something like my-store.myshopify.com" },
      { status: 400 }
    );
  }

  const clientId = process.env.SHOPIFY_API_KEY;
  if (!clientId) {
    return NextResponse.json(
      { error: "SHOPIFY_API_KEY is not configured." },
      { status: 500 }
    );
  }

  // Get user session to store user_id in cookie
  let userId = "";
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        get(name: string) {
          return req.cookies.get(name)?.value;
        },
        set() {},
        remove() {},
      },
    });

    const { data: { session } } = await supabase.auth.getSession();
    userId = session?.user?.id || "";
  } catch (err) {
    console.error("Failed to get session in connect:", err);
  }

  const scopes = ["read_orders", "read_products", "read_customers"].join(",");
  const origin = new URL(req.url).origin;
  const redirectUri = `${origin}/api/shopify/callback`;
  const nonce = crypto.randomBytes(16).toString("hex");
  const state = `${nonce}.${userId}`;

  const authUrl = new URL(`https://${shop}/admin/oauth/authorize`);
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("scope", scopes);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl.toString());

  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 10,
  };

  response.cookies.set("shopify_oauth_state", state, cookieOptions);
  response.cookies.set("shopify_oauth_shop", shop, cookieOptions);

  // Store user_id so callback can find it even if session is lost
  if (userId) {
    response.cookies.set("shopify_user_id", userId, cookieOptions);
  }

  return response;
}
