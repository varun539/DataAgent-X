
"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, Eye, EyeOff, Loader2, ArrowRight } from "lucide-react";

type Mode = "login" | "signup" | "forgot";

export default function LoginPage() {
  const getReferralCode = (): string | null => {
    try {
      const stored = window.localStorage.getItem("dax_referral_code");

      if (stored) {
        return stored;
      }

      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref")?.trim();

      if (ref) {
        const normalized = ref.toUpperCase();

        window.localStorage.setItem(
          "dax_referral_code",
          normalized
        );

        return normalized;
      }

      return null;
    } catch {
      return null;
    }
  };

  const buildCallbackUrl = (): string => {
    const referralCode = getReferralCode();

    const callbackUrl = new URL(
      `${window.location.origin}/auth/callback`
    );

    if (referralCode) {
      callbackUrl.searchParams.set("ref", referralCode);
    }

    return callbackUrl.toString();
  };

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    type: "error" | "success";
  } | null>(null);

  // ...rest of existing login page implementation...
