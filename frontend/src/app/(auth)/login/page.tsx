"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { ArrowRight, Lock, Mail, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [mode, setMode] = useState<"email" | "password">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifyingLink, setVerifyingLink] = useState(false);

  const finishSignIn = async (accessToken: string) => {
    const authResult = await login(accessToken);
    if (authResult?.user?.is_client) {
      router.push("/portal");
    } else if (authResult?.isSpecialist) {
      router.push("/tasks");
    } else {
      router.push("/dashboard");
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const googleToken = params.get("google_token");
    const googleError = params.get("google_error");
    const magicToken = params.get("magic_token");

    if (googleError) {
      setError("Google sign-in could not be completed. Please try again.");
      return;
    }

    if (googleToken) {
      setVerifyingLink(true);
      setError("");
      (async () => {
        try {
          await finishSignIn(googleToken);
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : "Failed to complete Google sign-in.");
          setVerifyingLink(false);
        }
      })();
      return;
    }

    if (!magicToken) return;

    setVerifyingLink(true);
    setError("");
    (async () => {
      try {
        const res = await authApi.verifyMagicLink(magicToken);
        await finishSignIn(res.access_token);
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : "This sign-in link is invalid or expired. Please request a new one."
        );
        setVerifyingLink(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSentMessage("");
    setLoading(true);

    try {
      if (mode === "email") {
        const res = await authApi.requestMagicLink(email.trim());
        setSentMessage(res.message);
      } else {
        const res = await authApi.login({ email, password });
        await finishSignIn(res.access_token);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to sign in. Please check your details and try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#101014] px-4 relative overflow-hidden select-none">
      {/* Background radial ambient glow */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-[#A78BFA]/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-[#69A9D8]/10 rounded-full blur-[100px] pointer-events-none" />

      <div className="max-w-md w-full surface-card rounded-3xl border border-white/[0.08] p-8 shadow-2xl relative z-10 space-y-6 hero-enter">
        {/* Title */}
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-heading font-bold text-[#F2F0F7] tracking-tight">Breiva</h1>
          <p className="text-xs text-[#A3A0B0] max-w-xs mx-auto">
            Operating system for creative social media agencies
          </p>
        </div>

        {verifyingLink ? (
          <div className="py-10 text-center space-y-3">
            <Loader2 className="w-6 h-6 text-[#A78BFA] animate-spin mx-auto" />
            <p className="text-xs text-[#F2F0F7] font-medium">Signing you in...</p>
          </div>
        ) : (
          <>
            {/* One-Click Google Sign-In */}
            <a
              href={`${process.env.NEXT_PUBLIC_API_URL || "https://api.breiva.in"}/auth/google/login`}
              className="w-full py-2.5 px-4 bg-white hover:bg-neutral-100 text-[#111114] font-semibold text-xs rounded-xl shadow-xs flex items-center justify-center gap-2.5 btn-press transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              <span>Continue with Google</span>
            </a>

            <div className="flex items-center gap-3 text-[11px] font-mono text-[#A3A0B0]/70 uppercase">
              <div className="flex-1 h-px bg-white/[0.08]" />
              <span>or</span>
              <div className="flex-1 h-px bg-white/[0.08]" />
            </div>

            {/* Mode Toggle */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#101014] border border-white/[0.08] text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode("email");
                  setError("");
                }}
                className={`py-2 rounded-lg transition-colors cursor-pointer ${
                  mode === "email"
                    ? "bg-[#A78BFA] text-[#101014] font-semibold"
                    : "text-[#A3A0B0] hover:text-[#F2F0F7]"
                }`}
              >
                Email Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("password");
                  setError("");
                  setSentMessage("");
                }}
                className={`py-2 rounded-lg transition-colors cursor-pointer ${
                  mode === "password"
                    ? "bg-[#A78BFA] text-[#101014] font-semibold"
                    : "text-[#A3A0B0] hover:text-[#F2F0F7]"
                }`}
              >
                Password
              </button>
            </div>

            {error && (
              <div className="p-3.5 bg-[#E16F7B]/10 border border-[#E16F7B]/30 text-[#E16F7B] text-xs rounded-xl font-medium flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {sentMessage && (
              <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-xl font-medium flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{sentMessage}</span>
              </div>
            )}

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
                    className="w-full bg-[#101014] hover:bg-[#13131A] focus:bg-[#17171E] border border-white/[0.08] rounded-xl text-xs text-[#F2F0F7] placeholder:text-[#A3A0B0]/50 pl-10 pr-4 py-2.5 focus:outline-none focus:border-[#A78BFA]/50 transition-[background-color,border-color] duration-150 font-mono"
                    placeholder="you@youragency.com"
                  />
                </div>
              </div>

              {mode === "password" && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[11px] font-mono font-medium text-[#A3A0B0] uppercase tracking-wider">
                      Password
                    </label>
                    <Link
                      href="/forgot-password"
                      className="text-[11px] text-[#A78BFA] hover:text-[#B69BFF] transition-colors"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#A3A0B0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-[#101014] hover:bg-[#13131A] focus:bg-[#17171E] border border-white/[0.08] rounded-xl text-xs text-[#F2F0F7] placeholder:text-[#A3A0B0]/50 pl-10 pr-4 py-2.5 focus:outline-none focus:border-[#A78BFA]/50 transition-[background-color,border-color] duration-150 font-mono"
                      placeholder="••••••••••••"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] font-bold text-xs rounded-xl shadow-xs flex items-center justify-center gap-2 btn-press disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <span>{mode === "email" ? "Sending link..." : "Signing in..."}</span>
                ) : (
                  <>
                    <span>{mode === "email" ? "Send Sign-In Link" : "Sign in to Workspace"}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#101014]" />
                  </>
                )}
              </button>
            </form>
          </>
        )}

        <div className="pt-4 border-t border-white/[0.08] text-center">
          <p className="text-xs text-[#A3A0B0]">
            Need an agency workspace?{" "}
            <Link href="/register" className="text-[#A78BFA] hover:text-[#B69BFF] font-semibold transition-colors">
              Create one in 30 seconds &rarr;
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
