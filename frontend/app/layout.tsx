import type { Metadata } from "next";
import { Syne } from "next/font/google";
import Script from "next/script";
import "./globals.css";

import PostLoginRouter from "@/components/PostLoginRouter";
import ReferralCapture from "@/components/ReferralCapture";

const syne = Syne({
  subsets: ["latin"],
  variable: "--font-syne",
});

export const metadata: Metadata = {
  title: "DataAgent X",
  description: "AI-powered customer and revenue intelligence",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={syne.variable}>
        {/* Lemon Squeezy affiliate configuration */}
        <Script id="lemon-squeezy-affiliate-config" strategy="afterInteractive">
          {`window.lemonSqueezyAffiliateConfig = { store: "dataagentx" };`}
        </Script>

        {/* Lemon Squeezy affiliate tracking */}
        <Script
          src="https://lmsqueezy.com/affiliate.js"
          strategy="afterInteractive"
        />

        {/* Lemon.js — provides LemonSqueezy.Affiliate.GetID() */}
        <Script
          src="https://app.lemonsqueezy.com/js/lemon.js"
          strategy="afterInteractive"
        />

        <ReferralCapture />
        <PostLoginRouter />

        {children}
      </body>
    </html>
  );
}
