import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const shop = (url.searchParams.get("shop") || "").trim().toLowerCase();

  if (!shop) {
    return NextResponse.json(
      { error: "Missing shop parameter. Please provide your Shopify store URL." },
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

  const scopes = [
    "read_orders",
    "read_products",
    "read_customers",
  ].join(",");

  const origin = new URL(req.url).origin;
  const redirectUri = `${origin}/api/shopify/callback`;

  const state = crypto.randomBytes(16).toString("hex");

  const authUrl = new URL(`https://${shop}/admin/oauth/authorize`);
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("scope", scopes);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl.toString());

  response.cookies.set("shopify_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 10,
  });

  response.cookies.set("shopify_oauth_shop", shop, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 10,
  });

  return response;
}