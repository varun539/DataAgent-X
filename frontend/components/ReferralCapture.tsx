"use client";

import { useEffect } from "react";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.dataagentx.app"
).replace(/\/$/, "");

const REFERRAL_STORAGE_KEY = "dax_referral_code";
const REFERRAL_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export default function ReferralCapture() {
  useEffect(() => {
    let cancelled = false;

    const captureReferral = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const rawCode = params.get("ref")?.trim().toUpperCase();

        if (!rawCode) {
          return;
        }

        // Validate the referral code server-side before persisting it.
        const response = await fetch(`${API_URL}/referrals/validate`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            referral_code: rawCode,
          }),
          cache: "no-store",
        });

        if (!response.ok) {
          return;
        }

        const data: {
          valid?: boolean;
          referral_code?: string;
        } = await response.json();

        const referralCode = (
          data.valid
            ? data.referral_code || rawCode
            : ""
        ).trim().toUpperCase();

        if (!referralCode || cancelled) {
          return;
        }

        // Browser persistence: the existing login page already reads this.
        window.localStorage.setItem(
          REFERRAL_STORAGE_KEY,
          referralCode
        );

        // Server-visible persistence: the auth callback can use this
        // even when the ?ref query parameter is no longer present.
        document.cookie = [
          `${REFERRAL_STORAGE_KEY}=${encodeURIComponent(referralCode)}`,
          "Path=/",
          `Max-Age=${REFERRAL_COOKIE_MAX_AGE}`,
          "SameSite=Lax",
          window.location.protocol === "https:" ? "Secure" : "",
        ]
          .filter(Boolean)
          .join("; ");
      } catch (error) {
        console.warn("Referral capture failed:", error);
      }
    };

    void captureReferral();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
