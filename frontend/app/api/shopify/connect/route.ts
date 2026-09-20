import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error("Supabase server configuration is missing.");
  }

  const cookieStore = await cookies();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          cookieStore.set(name, value, options);
        }
      },
    },
  });

  return { supabase, cookieStore };
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const shop = (url.searchParams.get("shop") || "").trim().toLowerCase();

  if (!shop) {
    return NextResponse.json(
      { error: "Missing shop parameter." },
      { status: 400 },
    );
  }

  if (!shop.endsWith(".myshopify.com")) {
    return NextResponse.json(
      {
        error:
          "Invalid Shopify domain. Use something like my-store.myshopify.com",
      },
      { status: 400 },
    );
  }

  const clientId = process.env.SHOPIFY_API_KEY;
  if (!clientId) {
    return NextResponse.json(
      { error: "SHOPIFY_API_KEY is not configured." },
      { status: 500 },
    );
  }

  try {
    // Never trust a browser-supplied user_id.
    // Resolve the authenticated Supabase user on the server.
    const { supabase, cookieStore } =
      await createSupabaseServerClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Authentication required. Please log in again." },
        { status: 401 },
      );
    }

    const userId = user.id;

    const scopes = [
      "read_orders",
      "read_products",
      "read_customers",
    ].join(",");

    const origin = url.origin;
    const redirectUri = `${origin}/api/shopify/callback`;

    // Opaque CSRF-protection state.
    // User identity is kept only in the server-side HttpOnly cookie.
    const state = crypto.randomBytes(32).toString("hex");

    const authUrl = new URL(
      `https://${shop}/admin/oauth/authorize`,
    );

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

    response.cookies.set(
      "shopify_oauth_state",
      state,
      cookieOptions,
    );

    response.cookies.set(
      "shopify_oauth_shop",
      shop,
      cookieOptions,
    );

    // Store only the server-verified authenticated identity.
    response.cookies.set(
      "shopify_user_id",
      userId,
      cookieOptions,
    );

    // Preserve any refreshed Supabase auth cookies created by getUser().
    for (const cookie of cookieStore.getAll()) {
      if (
        cookie.name.startsWith("sb-") &&
        cookie.value
      ) {
        response.cookies.set(
          cookie.name,
          cookie.value,
          {
            path: "/",
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
          },
        );
      }
    }

    return response;
  } catch (error) {
    console.error("Shopify OAuth start failed:", error);

    return NextResponse.json(
      { error: "Unable to start Shopify connection." },
      { status: 500 },
    );
  }
}
