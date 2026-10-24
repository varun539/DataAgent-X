"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import {
  Turnstile,
  type TurnstileInstance,
} from "@marsidev/react-turnstile";
import { supabase } from "@/lib/supabase";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
} from "lucide-react";

type Mode = "login" | "signup" | "forgot";

export default function LoginPage() {
  const getReferralCode = (): string | null => {
    try {
      const stored = window.localStorage.getItem(
        "dax_referral_code"
      );

      if (stored) {
        return stored;
      }

      const params = new URLSearchParams(
        window.location.search
      );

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
      callbackUrl.searchParams.set(
        "ref",
        referralCode
      );
    }

    return callbackUrl.toString();
  };

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] =
    useState(false);

  // Only the public Cloudflare Sitekey belongs in frontend code.
  const turnstileSiteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  const turnstileRef = useRef<TurnstileInstance | null>(null);

  const [captchaToken, setCaptchaToken] =
    useState<string | null>(null);

  const resetCaptcha = () => {
    turnstileRef.current?.reset();
    setCaptchaToken(null);
  };

  const [message, setMessage] = useState<{
    text: string;
    type: "error" | "success";
  } | null>(null);

  const friendlyError = (msg: string): string => {
    if (msg.includes("Invalid login credentials")) {
      return "Wrong email or password. Try again.";
    }

    if (msg.includes("Email not confirmed")) {
      return "Please verify your email first. Check your inbox.";
    }

    if (msg.includes("User already registered")) {
      return "Account already exists. Sign in instead.";
    }

    if (msg.includes("Password should be")) {
      return "Password must be at least 6 characters.";
    }

    if (msg.includes("Unable to validate")) {
      return "Session expired. Please try again.";
    }

    if (msg.toLowerCase().includes("rate limit")) {
      return "Too many attempts. Wait a minute and try again.";
    }

    return msg;
  };

  const handleGoogleLogin = async () => {
    try {
      setGoogleLoading(true);
      setMessage(null);

      const callbackUrl = buildCallbackUrl();

      const { error } =
        await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: callbackUrl,
          },
        });

      if (error) {
        setMessage({
          text: friendlyError(error.message),
          type: "error",
        });
      }
    } catch {
      setMessage({
        text: "Google sign-in failed. Try again.",
        type: "error",
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setMessage({
        text: "Enter your email address first.",
        type: "error",
      });
      return;
    }

    if (!turnstileSiteKey) {
      setMessage({
        text: "Security verification is not configured. Please try again later.",
        type: "error",
      });
      return;
    }

    const token = captchaToken;

    if (!token) {
      setMessage({
        text: "Please complete the security verification first.",
        type: "error",
      });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          email,
          {
            redirectTo: `${window.location.origin}/auth/reset-password`,
            captchaToken: token,
          }
        );

      if (error) {
        setMessage({
          text: friendlyError(error.message),
          type: "error",
        });
      } else {
        setMessage({
          text: "Password reset link sent! Check your inbox.",
          type: "success",
        });
      }
    } catch {
      setMessage({
        text: "Something went wrong. Try again.",
        type: "error",
      });
    } finally {
      resetCaptcha();
      setLoading(false);
    }
  };

  const handleAuth = async () => {
    if (mode === "forgot") {
      await handleForgotPassword();
      return;
    }

    if (!email.trim()) {
      setMessage({
        text: "Please enter your email address.",
        type: "error",
      });
      return;
    }

    if (!password) {
      setMessage({
        text: "Please enter your password.",
        type: "error",
      });
      return;
    }

    if (password.length < 6) {
      setMessage({
        text: "Password must be at least 6 characters.",
        type: "error",
      });
      return;
    }

    if (!turnstileSiteKey) {
      setMessage({
        text: "Security verification is not configured. Please try again later.",
        type: "error",
      });
      return;
    }

    const token = captchaToken;

    if (!token) {
      setMessage({
        text: "Please complete the security verification first.",
        type: "error",
      });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      if (mode === "login") {
        const { data, error } =
          await supabase.auth.signInWithPassword({
            email,
            password,
            options: {
              captchaToken: token,
            },
          });

        if (error) {
          setMessage({
            text: friendlyError(error.message),
            type: "error",
          });
          return;
        }

        if (!data?.session?.access_token) {
          setMessage({
            text: "Login succeeded, but your session could not be established. Please try again.",
            type: "error",
          });
          return;
        }

        // PostLoginRouter handles post-login routing.
      } else {
        const callbackUrl = buildCallbackUrl();

        const { error } =
          await supabase.auth.signUp({
            email,
            password,
            options: {
              emailRedirectTo: callbackUrl,
              captchaToken: token,
            },
          });

        if (error) {
          setMessage({
            text: friendlyError(error.message),
            type: "error",
          });
          return;
        }

        setMessage({
          text: "Account created! Check your inbox and click the verification link to get started.",
          type: "success",
        });
      }
    } catch {
      setMessage({
        text: "Something went wrong. Please try again.",
        type: "error",
      });
    } finally {
      resetCaptcha();
      setLoading(false);
    }
  };

  const handleKeyDown = (
    e: KeyboardEvent<HTMLInputElement>
  ) => {
    if (
      e.key === "Enter" &&
      !loading &&
      !googleLoading
    ) {
      void handleAuth();
    }
  };

  const switchMode = (newMode: Mode) => {
    resetCaptcha();
    setMode(newMode);
    setMessage(null);
    setEmail("");
    setPassword("");
  };

  const heading = {
    login: "Welcome back",
    signup: "Create account",
    forgot: "Reset password",
  }[mode];

  const subheading = {
    login:
      "Sign in to your AI-powered Ecommerce intelligence dashboard.",
    signup:
      "Set up your AI analytics workspace in seconds.",
    forgot:
      "Enter your email and we'll send you a reset link.",
  }[mode];

  const buttonLabel = {
    login: "Sign In",
    signup: "Create Account",
    forgot: "Send Reset Link",
  }[mode];

  return (
    <main className="min-h-screen bg-[#050507] text-white flex items-center justify-center px-6 overflow-hidden relative">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-indigo-600/10 blur-[120px] rounded-full pointer-events-none" />

      <div className="absolute bottom-0 right-0 w-80 h-80 bg-violet-600/8 blur-[100px] rounded-full pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="rounded-3xl border border-white/[0.07] bg-white/[0.03] p-8 backdrop-blur-2xl shadow-2xl shadow-black/50">
          <div className="flex flex-col items-center mb-8">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 mb-4">
              <Sparkles
                size={24}
                className="text-white"
              />
            </div>

            <h1 className="text-2xl font-black tracking-tight">
              {heading}
            </h1>

            <p className="text-slate-500 text-sm mt-2 text-center max-w-xs leading-relaxed">
              {subheading}
            </p>
          </div>

          <div className="space-y-3">
            {mode !== "forgot" && (
              <>
                <button
                  onClick={handleGoogleLogin}
                  disabled={
                    loading || googleLoading
                  }
                  className="w-full py-3 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] hover:border-white/[0.14] transition-all flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed group"
                >
                  {googleLoading ? (
                    <Loader2
                      size={18}
                      className="animate-spin text-slate-400"
                    />
                  ) : (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 18 18"
                    >
                      <path
                        fill="#4285F4"
                        d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
                      />

                      <path
                        fill="#34A853"
                        d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
                      />

                      <path
                        fill="#FBBC05"
                        d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
                      />

                      <path
                        fill="#EA4335"
                        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
                      />
                    </svg>
                  )}

                  <span className="font-semibold text-sm text-slate-200 group-hover:text-white transition-colors">
                    Continue with Google
                  </span>
                </button>

                <div className="flex items-center gap-3 py-1">
                  <div className="flex-1 h-px bg-white/[0.07]" />

                  <span className="text-[10px] uppercase tracking-[3px] text-slate-600">
                    or
                  </span>

                  <div className="flex-1 h-px bg-white/[0.07]" />
                </div>
              </>
            )}

            <div className="relative">
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) =>
                  setEmail(e.target.value)
                }
                onKeyDown={handleKeyDown}
                autoComplete="email"
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-sm outline-none transition-all focus:border-indigo-500/60 focus:bg-white/[0.05] placeholder:text-slate-600 text-white"
              />
            </div>

            {mode !== "forgot" && (
              <div className="relative">
                <input
                  type={
                    showPass
                      ? "text"
                      : "password"
                  }
                  placeholder="Password"
                  value={password}
                  onChange={(e) =>
                    setPassword(e.target.value)
                  }
                  onKeyDown={handleKeyDown}
                  autoComplete={
                    mode === "login"
                      ? "current-password"
                      : "new-password"
                  }
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 pr-11 text-sm outline-none transition-all focus:border-indigo-500/60 focus:bg-white/[0.05] placeholder:text-slate-600 text-white"
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowPass((v) => !v)
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors p-1"
                >
                  {showPass ? (
                    <EyeOff size={15} />
                  ) : (
                    <Eye size={15} />
                  )}
                </button>
              </div>
            )}

            {mode === "login" && (
              <div className="flex justify-end">
                <button
                  onClick={() =>
                    switchMode("forgot")
                  }
                  className="text-xs text-slate-500 hover:text-indigo-400 transition-colors"
                >
                  Forgot password?
                </button>
              </div>
            )}

            {turnstileSiteKey ? (
              <div className="flex justify-center py-2">
                <Turnstile
                  ref={turnstileRef}
                  siteKey={turnstileSiteKey}
                  options={{ refreshExpired: "manual" }}
                  onSuccess={(token) => {
                    setCaptchaToken(token);
                    setMessage((current) =>
                      current?.text ===
                      "Security verification failed to load. Refresh the page and try again."
                        ? null
                        : current
                    );
                  }}
                  onExpire={() => {
                    setCaptchaToken(null);
                    turnstileRef.current?.reset();
                  }}
                  onError={() => {
                    setCaptchaToken(null);
                    setMessage({
                      text: "Security verification failed to load. Refresh the page and try again.",
                      type: "error",
                    });
                  }}
                />
              </div>
            ) : (
              <p className="text-center text-xs text-amber-300">
                Security verification is not configured.
              </p>
            )}

            <button
              onClick={() => void handleAuth()}
              disabled={
                loading || googleLoading
              }
              className="w-full py-3 rounded-xl bg-white text-black font-black text-sm hover:bg-slate-100 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-1"
            >
              {loading ? (
                <Loader2
                  size={16}
                  className="animate-spin"
                />
              ) : (
                <>
                  {buttonLabel}
                  <ArrowRight size={15} />
                </>
              )}
            </button>

            {mode === "login" && (
              <p className="text-center text-sm text-slate-500 pt-1">
                Don&apos;t have an account?
                <button
                  onClick={() =>
                    switchMode("signup")
                  }
                  className="ml-1.5 text-indigo-400 hover:text-indigo-300 transition-colors font-semibold"
                >
                  Sign up
                </button>
              </p>
            )}

            {mode === "signup" && (
              <p className="text-center text-sm text-slate-500 pt-1">
                Already have an account?
                <button
                  onClick={() =>
                    switchMode("login")
                  }
                  className="ml-1.5 text-indigo-400 hover:text-indigo-300 transition-colors font-semibold"
                >
                  Sign in
                </button>
              </p>
            )}

            {mode === "forgot" && (
              <p className="text-center text-sm text-slate-500 pt-1">
                Remember your password?
                <button
                  onClick={() =>
                    switchMode("login")
                  }
                  className="ml-1.5 text-indigo-400 hover:text-indigo-300 transition-colors font-semibold"
                >
                  Sign in
                </button>
              </p>
            )}
          </div>

          <AnimatePresence mode="wait">
            {message && (
              <motion.div
                key={message.text}
                initial={{
                  opacity: 0,
                  y: 6,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                exit={{
                  opacity: 0,
                  y: -4,
                }}
                className={`mt-5 px-4 py-3 rounded-xl text-xs font-medium text-center leading-relaxed ${
                  message.type === "success"
                    ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
                    : "bg-red-500/10 border border-red-500/20 text-red-300"
                }`}
              >
                {message.text}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <p className="text-center text-[11px] text-slate-600 mt-5">
          By continuing, you agree to our{" "}
          <span className="text-slate-500 hover:text-slate-400 cursor-pointer transition-colors">
            Terms
          </span>{" "}
          and{" "}
          <span className="text-slate-500 hover:text-slate-400 cursor-pointer transition-colors">
            Privacy Policy
          </span>
        </p>
      </motion.div>
    </main>
  );
}