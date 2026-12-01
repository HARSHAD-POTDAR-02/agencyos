import Link from "next/link";
import { ArrowLeft, LayoutDashboard } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111114] font-sans antialiased flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-[#FFFFFF] border border-[#EAE7DF] shadow-[0_20px_50px_-15px_rgba(17,17,20,0.08)] p-8 sm:p-10 space-y-6 text-center hero-enter">
        <span className="inline-block text-[11px] font-mono uppercase tracking-wider text-[#0F7B6C] font-semibold">
          404 // PAGE NOT FOUND
        </span>
        <h1 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
          This route isn&apos;t in the workspace.
        </h1>
        <p className="text-sm text-[#6B6A65] leading-relaxed">
          The page you requested may have moved, expired, or never existed. Return to the overview or jump straight into your agency dashboard.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="min-h-[44px] px-5 py-2.5 rounded-full text-xs font-medium bg-[#111114] text-white hover:bg-[#2F2E2B] btn-press inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
          <Link
            href="/dashboard"
            className="min-h-[44px] px-5 py-2.5 rounded-full text-xs font-medium bg-[#FFFFFF] border border-[#EAE7DF] text-[#111114] hover:bg-[#F3F1EC] btn-press inline-flex items-center gap-2"
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-[#6B6A65]" />
            <span>Open Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
