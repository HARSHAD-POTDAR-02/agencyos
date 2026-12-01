"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Lock, CheckCircle2, AlertCircle, ArrowRight } from "lucide-react";
import { authApi } from "@/lib/api";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError("Missing reset token. Please request a new password reset link.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.resetPassword(token, password);
      setSuccess(res.message);
      setTimeout(() => router.push("/login"), 2000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md w-full surface-card rounded-3xl border border-white/[0.08] p-8 shadow-2xl space-y-6 hero-enter">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-[#20202A] border border-white/[0.08] flex items-center justify-center text-[#A78BFA] font-heading font-extrabold text-xl mx-auto">
          A
        </div>
        <h1 className="text-2xl font-heading font-bold text-[#F2F0F7] tracking-tight">
          Choose a New Password
        </h1>
        <p className="text-xs text-[#A3A0B0]">
          Enter a strong password (minimum 8 characters) for your workspace.
        </p>
      </div>

      {error && (
        <div className="p-3.5 bg-[#E16F7B]/10 border border-[#E16F7B]/30 text-[#E16F7B] text-xs rounded-xl flex items-center gap-2.5 toast-enter">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success ? (
        <div className="p-4 bg-[#45B88A]/10 border border-[#45B88A]/30 text-[#45B88A] text-xs rounded-xl space-y-2 toast-enter">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Password Updated</span>
          </div>
          <p className="text-[#F2F0F7]/85">{success} Redirecting to Sign In...</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-mono font-medium text-[#A3A0B0] uppercase tracking-wider mb-1.5">
              New Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#A3A0B0] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#101014] border border-white/[0.08] rounded-xl text-xs text-[#F2F0F7] pl-10 pr-4 py-2.5 focus:outline-none focus:border-[#A78BFA]/50 font-mono"
                placeholder="Minimum 8 characters"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono font-medium text-[#A3A0B0] uppercase tracking-wider mb-1.5">
              Confirm Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#A3A0B0] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="w-full bg-[#101014] border border-white/[0.08] rounded-xl text-xs text-[#F2F0F7] pl-10 pr-4 py-2.5 focus:outline-none focus:border-[#A78BFA]/50 font-mono"
                placeholder="Re-enter password"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] font-bold text-xs rounded-xl flex items-center justify-center gap-2 btn-press disabled:opacity-50 cursor-pointer"
          >
            <span>{loading ? "Updating..." : "Update Password"}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      <div className="pt-4 border-t border-white/[0.08] text-center">
        <Link href="/login" className="text-xs text-[#A78BFA] hover:text-[#B69BFF] font-semibold">
          Return to Sign In
        </Link>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#101014] px-4">
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
