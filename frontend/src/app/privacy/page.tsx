import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/landing/Navbar";

export default function PrivacyPage() {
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
              LEGAL // PRIVACY POLICY
            </span>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-[#111114]">
              Privacy Policy
            </h1>
            <p className="text-xs font-mono text-[#8C8A84]">
              Last updated: December 1, 2026 · Breiva
            </p>
          </div>

          <section className="space-y-2 text-sm text-[#37352F] leading-relaxed">
            <h2 className="font-heading font-bold text-base text-[#111114]">1. Data We Collect</h2>
            <p>
              We collect account information you provide (name, work email, agency workspace details), client brand assets and campaign content you upload, and operational telemetry needed to deliver scheduled publishing and client review links.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#37352F] leading-relaxed">
            <h2 className="font-heading font-bold text-base text-[#111114]">2. Zero AI Training on Client IP</h2>
            <p>
              Your client brand charters, Mind Memory Vault rules, deliverables, and campaign performance data are strictly isolated per agency tenant and are never used to train external foundation models.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#37352F] leading-relaxed">
            <h2 className="font-heading font-bold text-base text-[#111114]">3. Third-Party Integrations</h2>
            <p>
              When you connect Instagram or Facebook accounts via Meta OAuth, access tokens are stored securely on our backend solely to publish approved content and retrieve engagement metrics on your behalf. You may disconnect accounts at any time.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#37352F] leading-relaxed">
            <h2 className="font-heading font-bold text-base text-[#111114]">4. Account Deletion &amp; Data Rights</h2>
            <p>
              You can permanently delete your account at any time from Workspace Settings. Upon deletion, your user credentials and active memberships are immediately revoked.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
