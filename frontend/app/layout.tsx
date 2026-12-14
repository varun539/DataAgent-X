import type { Metadata } from "next";
import { Inter, Syne } from "next/font/google";
import "./globals.css";

import PostLoginRouter from "@/components/PostLoginRouter";
import ReferralCapture from "@/components/ReferralCapture";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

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
      <body className={`${inter.variable} ${syne.variable}`}>
        <ReferralCapture />
        <PostLoginRouter />
        {children}
      </body>
    </html>
  );
}
