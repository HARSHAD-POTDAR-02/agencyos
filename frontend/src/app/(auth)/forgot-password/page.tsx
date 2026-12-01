"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Mail, ArrowLeft, CheckCircle2, AlertCircle, Send } from "lucide-react";
import { authApi } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setSentMessage(res.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not send reset email.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#101014] px-4 relative overflow-hidden">
      <div className="max-w-md w-full surface-card rounded-3xl border border-white/[0.08] p-8 shadow-2xl space-y-6 hero-enter">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#20202A] border border-white/[0.08] flex items-center justify-center text-[#A78BFA] font-heading font-extrabold text-xl mx-auto">
            A
          </div>
          <h1 className="text-2xl font-heading font-bold text-[#F2F0F7] tracking-tight">
            Reset Password
          </h1>
          <p className="text-xs text-[#A3A0B0]">
            Enter your work email and we&apos;ll send you a 30-minute reset link.
          </p>
        </div>

        {error && (
          <div className="p-3.5 bg-[#E16F7B]/10 border border-[#E16F7B]/30 text-[#E16F7B] text-xs rounded-xl flex items-center gap-2.5 toast-enter">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {sentMessage ? (
          <div className="p-4 bg-[#45B88A]/10 border border-[#45B88A]/30 text-[#45B88A] text-xs rounded-xl space-y-2 toast-enter">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Check your inbox</span>
            </div>
            <p className="text-[#F2F0F7]/85 leading-relaxed">{sentMessage}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono font-medium text-[#A3A0B0] uppercase tracking-wider mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#A3A0B0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#101014] border border-white/[0.08] rounded-xl text-xs text-[#F2F0F7] placeholder:text-[#A3A0B0]/50 pl-10 pr-4 py-2.5 focus:outline-none focus:border-[#A78BFA]/50 font-mono"
                  placeholder="you@agency.com"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] font-bold text-xs rounded-xl flex items-center justify-center gap-2 btn-press disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{loading ? "Sending..." : "Send Reset Link"}</span>
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-white/[0.08] text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs text-[#A3A0B0] hover:text-[#F2F0F7] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Sign In</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
