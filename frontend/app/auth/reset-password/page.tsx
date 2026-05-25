"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { motion } from "framer-motion";
import { Sparkles, Eye, EyeOff, Loader2, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password,    setPassword]    = useState("");
  const [confirm,     setConfirm]     = useState("");
  const [showPass,    setShowPass]    = useState(false);
  const [loading,     setLoading]     = useState(false);
  const [message,     setMessage]     = useState<{ text: string; type: "error" | "success" } | null>(null);
  const [validSession, setValidSession] = useState(false);
  const [checking,    setChecking]    = useState(true);

  useEffect(() => {
    // Supabase puts the token in the URL hash after redirect
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setValidSession(true);
      } else {
        setMessage({ text: "Invalid or expired reset link. Please request a new one.", type: "error" });
      }
      setChecking(false);
    });
  }, []);

  const handleReset = async () => {
    if (!password) {
      setMessage({ text: "Enter a new password.", type: "error" });
      return;
    }
    if (password.length < 6) {
      setMessage({ text: "Password must be at least 6 characters.", type: "error" });
      return;
    }
    if (password !== confirm) {
      setMessage({ text: "Passwords don't match.", type: "error" });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage({ text: error.message, type: "error" });
      } else {
        setMessage({ text: "Password updated! Redirecting to dashboard...", type: "success" });
        setTimeout(() => router.push("/dashboard"), 2000);
      }
    } catch {
      setMessage({ text: "Something went wrong. Try again.", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  if (checking) {
    return (
      <main className="min-h-screen bg-[#050507] flex items-center justify-center">
        <div className="w-12 h-12 rounded-2xl border border-indigo-500/20 bg-indigo-500/10 animate-pulse" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#050507] text-white flex items-center justify-center px-6 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-indigo-600/10 blur-[120px] rounded-full pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="rounded-3xl border border-white/[0.07] bg-white/[0.03] p-8 backdrop-blur-2xl shadow-2xl shadow-black/50">

          <div className="flex flex-col items-center mb-8">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 mb-4">
              <Sparkles size={24} className="text-white" />
            </div>
            <h1 className="text-2xl font-black tracking-tight">Set new password</h1>
            <p className="text-slate-500 text-sm mt-2 text-center">
              Choose a strong password for your account.
            </p>
          </div>

          {validSession ? (
            <div className="space-y-3">
              {/* New password */}
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  placeholder="New password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && handleReset()}
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 pr-11 text-sm outline-none transition-all focus:border-indigo-500/60 focus:bg-white/[0.05] placeholder:text-slate-600 text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors p-1"
                >
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>

              {/* Confirm password */}
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  placeholder="Confirm new password"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && handleReset()}
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-sm outline-none transition-all focus:border-indigo-500/60 focus:bg-white/[0.05] placeholder:text-slate-600 text-white"
                />
              </div>

              <button
                onClick={handleReset}
                disabled={loading}
                className="w-full py-3 rounded-xl bg-white text-black font-black text-sm hover:bg-slate-100 transition-all disabled:opacity-50 flex items-center justify-center gap-2 mt-1"
              >
                {loading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <>Update Password <ArrowRight size={15} /></>
                )}
              </button>
            </div>
          ) : (
            <div className="text-center">
              <button
                onClick={() => router.push("/login")}
                className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm transition-all"
              >
                Back to Login
              </button>
            </div>
          )}

          {message && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className={`mt-5 px-4 py-3 rounded-xl text-xs font-medium text-center leading-relaxed ${
                message.type === "success"
                  ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
                  : "bg-red-500/10 border border-red-500/20 text-red-300"
              }`}
            >
              {message.text}
            </motion.div>
          )}
        </div>
      </motion.div>
    </main>
  );
}
