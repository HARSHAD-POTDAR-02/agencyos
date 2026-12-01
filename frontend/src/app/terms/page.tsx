import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/landing/Navbar";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111114] font-sans antialiased">
      <Navbar />
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-[#6B6A65] hover:text-[#111114] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Breiva</span>
        </Link>

        <article className="bg-[#FFFFFF] border border-[#EAE7DF] p-6 sm:p-10 space-y-6">
          <div className="space-y-2 border-b border-[#EAE7DF] pb-6">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#0F7B6C] font-semibold">
              LEGAL // TERMS OF SERVICE
            </span>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-[#111114]">
              Terms of Service
            </h1>
            <p className="text-xs font-mono text-[#8C8A84]">
              Last updated: December 1, 2026 · Breiva
            </p>
          </div>

          <section className="space-y-2 text-sm text-[#37352F] leading-relaxed">
            <h2 className="font-heading font-bold text-base text-[#111114]">1. Workspace &amp; Account Responsibilities</h2>
            <p>
              You are responsible for maintaining the confidentiality of your login credentials, managing team member roles inside your agency workspace, and ensuring you have client authorization before publishing to connected social channels.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#37352F] leading-relaxed">
            <h2 className="font-heading font-bold text-base text-[#111114]">2. Client Content Ownership</h2>
            <p>
              You and your clients retain 100% ownership of all brand guidelines, media uploads, scripts, and published assets created inside Breiva.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#37352F] leading-relaxed">
            <h2 className="font-heading font-bold text-base text-[#111114]">3. AI Credits &amp; Fair Use</h2>
            <p>
              AI visual generation and campaign orchestration consume workspace credits as displayed in Billing &amp; Credits. Automated abuse, scraping, or unauthorized access attempts are prohibited.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#37352F] leading-relaxed">
            <h2 className="font-heading font-bold text-base text-[#111114]">4. Termination</h2>
            <p>
              You may terminate your account at any time from Workspace Settings. These terms are governed by applicable law without prejudice to statutory consumer protections.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
