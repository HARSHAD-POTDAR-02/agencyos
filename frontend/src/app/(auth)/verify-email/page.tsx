"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, Loader2, ArrowRight } from "lucide-react";
import { authApi } from "@/lib/api";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("Verifying your email address...");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token.");
      return;
    }
    authApi
      .verifyEmail(token)
      .then((res) => {
        setStatus("success");
        setMessage(res.message);
      })
      .catch((err: unknown) => {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Invalid or expired verification link.");
      });
  }, [token]);

  return (
    <div className="max-w-md w-full surface-card rounded-3xl border border-white/[0.08] p-8 shadow-2xl text-center space-y-5 hero-enter">
      {status === "loading" && <Loader2 className="w-8 h-8 text-[#A78BFA] animate-spin mx-auto" />}
      {status === "success" && <CheckCircle2 className="w-10 h-10 text-[#45B88A] mx-auto" />}
      {status === "error" && <AlertCircle className="w-10 h-10 text-[#E16F7B] mx-auto" />}

      <div className="space-y-2">
        <h1 className="text-xl font-heading font-bold text-[#F2F0F7]">
          {status === "loading"
            ? "Verifying Email"
            : status === "success"
            ? "Email Verified"
            : "Verification Failed"}
        </h1>
        <p className="text-xs text-[#A3A0B0] leading-relaxed">{message}</p>
      </div>

      <Link
        href="/login"
        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] text-xs font-bold btn-press"
      >
        <span>Continue to Sign In</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#101014] px-4">
      <Suspense fallback={null}>
        <VerifyEmailContent />
      </Suspense>
    </div>
  );
}
