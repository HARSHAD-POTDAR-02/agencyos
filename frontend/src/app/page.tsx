"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Brain,
  CalendarDays,
  MessagesSquare,
  Lock,
  Unlock,
  Check,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  RotateCcw,
  Eye,
  EyeOff,
  Film,
  Layers,
  Cpu,
  Smartphone,
} from "lucide-react";
import { Navbar } from "@/components/landing/Navbar";
import { CommandPalette } from "@/components/landing/CommandPalette";
import { InteractiveWorkspace, ClientKey } from "@/components/landing/InteractiveWorkspace";
import { TeleprompterPreview } from "@/components/landing/TeleprompterPreview";

const STONE_GRAIN_STYLE: React.CSSProperties = {
  backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)' opacity='0.025'/%3E%3C/svg%3E")`,
};

const FAQ_ITEMS = [
  {
    q: "What is Breiva?",
    a: "Breiva is an AI-powered operating system for marketing agencies. It connects campaign intelligence, content creation, client management, team operations, approvals and delivery in one workspace.",
  },
  {
    q: "Who is Breiva designed for?",
    a: "Breiva is initially designed for social media marketing agencies, digital marketing agencies and creative agencies that manage campaigns and deliver marketing work for multiple clients.",
  },
  {
    q: "Is Breiva just another AI content generator?",
    a: "No. Content generation is one part of the platform. Breiva also connects campaign research, strategy, client workflows, team operations, approvals and delivery.",
  },
  {
    q: "Can I manage multiple clients?",
    a: "Breiva is designed to help agencies organize and manage work across multiple client accounts and campaigns.",
  },
  {
    q: "How does Campaign Intelligence work?",
    a: "Breiva uses a coordinated set of specialized AI capabilities for brand understanding, market research, performance analysis, campaign strategy, content architecture and quality evaluation.",
  },
  {
    q: "Can my team collaborate inside Breiva?",
    a: "Yes. Breiva supports team-oriented agency workflows, including task assignments and campaign execution.",
  },
  {
    q: "How do client approvals work?",
    a: "You can share a secure review link with a client. They can review the work and approve it or request changes without needing to navigate the full application.",
  },
  {
    q: "Which social platforms are supported?",
    a: "Breiva currently focuses on supported Meta social publishing workflows. Specific platform capabilities and integrations are presented within the product.",
  },
  {
    q: "How does AI credit consumption work?",
    a: "AI operations consume credits according to the subscription and applicable usage rules. Refer to the pricing page for current allocations and top-up details.",
  },
  {
    q: "Will Breiva support other marketing channels?",
    a: "Breiva's longer-term direction includes expanding beyond social media into broader digital marketing workflows and campaign channels. Availability depends on the features released.",
  },
];

export default function LandingPage() {
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [workspaceRoute, setWorkspaceRoute] = useState<any>("dashboard");
  const [workspaceClient, setWorkspaceClient] = useState<ClientKey>("solis");

  // Stage 1: Hero Multi-Client Dispatch Queue
  const [selectedHeroClient, setSelectedHeroClient] = useState<ClientKey>("solis");

  // Brand Intelligence interactive proofreader
  const [violationTriggered, setViolationTriggered] = useState(false);

  // Client Approvals interactive phone slider
  const [slideProgress, setSlideProgress] = useState<number>(0);
  const [mobileApproved, setMobileApproved] = useState(false);
  const [showDesktopToast, setShowDesktopToast] = useState(false);

  // Operations controls
  const [upstreamApproved, setUpstreamApproved] = useState(false);
  const [crmReplied, setCrmReplied] = useState(false);
  const [rbacRole, setRbacRole] = useState<"owner" | "freelancer">("owner");

  // FAQ accordion
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  useEffect(() => {
    const openListener = () => setIsCommandPaletteOpen(true);
    window.addEventListener("agencyos:open-command-palette", openListener);
    return () => window.removeEventListener("agencyos:open-command-palette", openListener);
  }, []);

  const triggerApproval = () => {
    setSlideProgress(100);
    setMobileApproved(true);
    setShowDesktopToast(true);
  };

  const handleSlideChange = (val: number) => {
    setSlideProgress(val);
    if (val >= 90) {
      triggerApproval();
    }
  };

  const handleResetApproval = () => {
    setSlideProgress(0);
    setMobileApproved(false);
    setShowDesktopToast(false);
  };

  const heroQueue: {
    key: ClientKey;
    client: string;
    vertical: string;
    campaign: string;
    stage: string;
    rule: string;
    channel: string;
    image: string;
    statusTone: "emerald" | "amber";
  }[] = [
    {
      key: "solis",
      client: "Osteria Solis",
      vertical: "Hospitality",
      campaign: "Winter Truffle Tasting Launch",
      stage: "Review Link Ready · Pending Client Approval",
      rule: "BRAND VERIFIED",
      channel: "IG Carousel",
      image: "/landing/solis-truffle.jpg",
      statusTone: "emerald",
    },
    {
      key: "linden",
      client: "Linden & Clay",
      vertical: "D2C Skincare",
      campaign: "Botanical Elixir Batch 09",
      stage: "Quality Gate Passed · Ready for Production",
      rule: "QA VERIFIED",
      channel: "IG Reel + Copy",
      image: "/landing/linden-elixir.jpg",
      statusTone: "emerald",
    },
    {
      key: "cairn",
      client: "Cairn Roasters",
      vertical: "Specialty Coffee",
      campaign: "Anaerobic Highland Micro-Lot",
      stage: "Approved · Scheduled for Delivery",
      rule: "APPROVED",
      channel: "Meta Publishing",
      image: "/landing/cairn-coffee.jpg",
      statusTone: "amber",
    },
  ];

  const activeHeroRow = heroQueue.find((r) => r.key === selectedHeroClient) ?? heroQueue[0];

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111114] font-sans antialiased selection:bg-[#EAE7DF] selection:text-[#111114]">
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectWorkspaceTab={(tab) => setWorkspaceRoute(tab)}
        onSelectClient={(client) => setWorkspaceClient(client)}
      />

      <Navbar onOpenCommandPalette={() => setIsCommandPaletteOpen(true)} />

      <div className="max-w-7xl mx-auto border-x border-[#EAE7DF] relative">
        <div className="absolute -top-2.5 -left-2.5 select-none font-mono text-xs text-[#8C8A84] pointer-events-none">+</div>
        <div className="absolute -top-2.5 -right-2.5 select-none font-mono text-xs text-[#8C8A84] pointer-events-none">+</div>

        {/* ═══════════════════════════════════════════════════════════════════════
            02. HERO SECTION
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="hero" className="border-b border-[#EAE7DF] bg-[#FAF9F6] relative">
          <div className="px-6 sm:px-10 lg:px-12 pt-14 pb-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div
                className="flex flex-wrap items-center gap-3 hero-enter"
                style={{ "--enter-delay": "0ms" } as React.CSSProperties}
              >
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FFFFFF] border border-[#EAE7DF] text-[11px] font-mono uppercase tracking-wider font-semibold text-[#111114]">
                  THE OPERATING SYSTEM FOR MODERN MARKETING AGENCIES
                </span>
              </div>

              <h1
                className="font-heading text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-[-0.04em] text-[#111114] leading-[1.06] hero-enter"
                style={{ "--enter-delay": "50ms" } as React.CSSProperties}
              >
                Run campaigns. Manage clients. Grow your agency.
              </h1>

              <div
                className="space-y-3 text-base sm:text-lg text-[#6B6A65] max-w-xl leading-[1.6] font-sans hero-enter"
                style={{ "--enter-delay": "95ms" } as React.CSSProperties}
              >
                <p>
                  From the first client brief to the final delivered campaign, Breiva brings your agency&apos;s entire workflow into one intelligent workspace.
                </p>
                <p>
                  Research opportunities, develop campaign strategies, create content, coordinate your team and manage client approvals — without juggling disconnected tools.
                </p>
              </div>

              <div
                className="flex flex-wrap items-center gap-3 pt-2 hero-enter"
                style={{ "--enter-delay": "140ms" } as React.CSSProperties}
              >
                <Link
                  href="/waitlist"
                  className="min-h-[44px] px-6 py-3 rounded-full text-sm font-medium bg-[#111114] text-white hover:bg-[#2F2E2B] btn-press flex items-center gap-2 font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] focus-visible:ring-offset-2"
                >
                  <span>Get started</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <a
                  href="#platform"
                  className="min-h-[44px] px-6 py-3 rounded-full text-sm font-medium bg-[#FFFFFF] border border-[#EAE7DF] text-[#111114] hover:bg-[#F3F1EC] btn-press flex items-center gap-2 font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] focus-visible:ring-offset-2"
                >
                  <span>Explore the platform</span>
                  <ChevronRight className="w-4 h-4 text-[#8C8A84]" />
                </a>

                <button
                  onClick={() => setIsCommandPaletteOpen(true)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono text-[#8C8A84] hover:text-[#111114] btn-press cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
                >
                  <kbd className="px-1.5 py-0.5 rounded bg-[#FFFFFF] border border-[#EAE7DF] text-[#111114]">⌘K</kbd>
                  <span>Index</span>
                </button>
              </div>

              <div className="pt-3 border-t border-[#EAE7DF] flex items-center gap-3">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0F7B6C] shrink-0" />
                <p className="text-sm sm:text-base font-heading font-semibold text-[#111114]">
                  Everything your agency needs to plan, create, manage and deliver campaigns.{" "}
                  <span className="text-[#0F7B6C]">All in one place.</span>
                </p>
              </div>
            </div>

            {/* Right Column: Live Platform Stack Specimen */}
            <div
              className="lg:col-span-6 space-y-3 hero-enter"
              style={{ "--enter-delay": "110ms" } as React.CSSProperties}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href="#brand-intelligence"
                  className="p-3.5 bg-[#FFFFFF] border border-[#EAE7DF] hover:border-[#111114]/40 landing-card-lift btn-press flex items-start gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
                >
                  <span className="w-7 h-7 rounded bg-[#F3F1EC] flex items-center justify-center text-[#111114] shrink-0">
                    <Layers className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] text-[#0F7B6C] font-semibold uppercase">
                      Pillar 01 · Brand Intelligence
                    </p>
                    <p className="font-heading font-semibold text-xs text-[#111114] mt-0.5">
                      Brand Context &amp; Guardrails
                    </p>
                    <p className="text-[11px] text-[#6B6A65] mt-0.5 leading-snug">
                      Voice, tone &amp; content restrictions built in
                    </p>
                  </div>
                </a>

                <a
                  href="#campaign-intelligence"
                  className="p-3.5 bg-[#111114] text-white border border-[#111114] hover:bg-[#1D1D22] landing-card-lift btn-press flex items-start gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F7B6C]"
                >
                  <span className="w-7 h-7 rounded bg-[#22222B] flex items-center justify-center text-emerald-400 shrink-0">
                    <Cpu className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] text-emerald-400 font-semibold uppercase">
                      Pillar 02 · Campaign Intelligence
                    </p>
                    <p className="font-heading font-semibold text-xs text-white mt-0.5">
                      6-Specialist AI Architecture
                    </p>
                    <p className="text-[11px] text-white/65 mt-0.5 leading-snug">
                      Research, strategy, content &amp; QA evaluation
                    </p>
                  </div>
                </a>
              </div>

              <div className="relative bg-[#FFFFFF] border border-[#EAE7DF] shadow-[0_20px_50px_-15px_rgba(17,17,20,0.10)]">
                <span className="absolute -top-2 -left-2 font-mono text-[10px] text-[#8C8A84] select-none">┌</span>
                <span className="absolute -top-2 -right-2 font-mono text-[10px] text-[#8C8A84] select-none">┐</span>
                <span className="absolute -bottom-2 -left-2 font-mono text-[10px] text-[#8C8A84] select-none">└</span>
                <span className="absolute -bottom-2 -right-2 font-mono text-[10px] text-[#8C8A84] select-none">┘</span>

                <div className="px-4 py-3 border-b border-[#EAE7DF] bg-[#FAF9F6] flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#111114] font-semibold uppercase tracking-wider">
                    Multi-Client Agency Workspace (3 Active Clients)
                  </span>
                  <span className="text-[#0F7B6C] font-semibold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0F7B6C] motion-safe:animate-pulse" />
                    CONNECTED WORKFLOW
                  </span>
                </div>

                <div className="divide-y divide-[#EAE7DF]">
                  {heroQueue.map((row) => {
                    const isSelected = row.key === selectedHeroClient;
                    return (
                      <button
                        key={row.key}
                        onClick={() => setSelectedHeroClient(row.key)}
                        aria-pressed={isSelected}
                        className={`group w-full px-4 py-3 text-left flex items-center justify-between gap-3 btn-press cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111114] ${
                          isSelected ? "bg-[#FAF9F6]" : "bg-[#FFFFFF] hover:bg-[#FAF9F6]/60"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg overflow-hidden border border-[#EAE7DF] shrink-0">
                            <img
                              src={row.image}
                              alt={row.campaign}
                              className="w-full h-full object-cover landing-photo-zoom"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-heading font-semibold text-xs text-[#111114] truncate">
                                {row.client}
                              </span>
                              <span className="text-[9px] font-mono text-[#8C8A84] uppercase">
                                {row.vertical}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#6B6A65] truncate mt-0.5">
                              {row.campaign}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 space-y-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[9px] font-mono font-semibold ${
                              row.statusTone === "emerald"
                                ? "bg-[#DDEDEA] text-[#0F7B6C]"
                                : "bg-[#FBF3DB] text-[#9A6700]"
                            }`}
                          >
                            {row.rule}
                          </span>
                          <p className="text-[10px] font-mono text-[#8C8A84] hidden sm:block">
                            {row.channel}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="px-4 py-2.5 border-t border-[#EAE7DF] bg-[#FAF9F6] flex items-center justify-between gap-3 text-[11px] font-mono">
                  <span className="text-[#6B6A65] truncate flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#0F7B6C] shrink-0" />
                    <span className="truncate">{activeHeroRow.stage}</span>
                  </span>
                  <a
                    href="#platform"
                    onClick={() => setWorkspaceClient(activeHeroRow.key)}
                    className="nav-link-underline text-[#111114] font-semibold hover:text-[#0F7B6C] transition-colors shrink-0 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] rounded-sm"
                  >
                    <span>Open {activeHeroRow.client.split(" ")[0]}</span>
                    <ArrowRight className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            03. THE PROBLEM
           ═══════════════════════════════════════════════════════════════════════ */}
        <section
          id="problem"
          style={STONE_GRAIN_STYLE}
          className="bg-[#F3F1EC] border-b border-[#EAE7DF] relative"
        >
          <div className="absolute -top-2.5 -left-2.5 select-none font-mono text-xs text-[#8C8A84] pointer-events-none">+</div>
          <div className="absolute -top-2.5 -right-2.5 select-none font-mono text-xs text-[#8C8A84] pointer-events-none">+</div>

          <div className="px-6 sm:px-10 lg:px-12 pt-16 pb-10 border-b border-[#EAE7DF] space-y-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#C93B2B] font-semibold">
              03 // THE WAY AGENCIES WORK IS BROKEN
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] max-w-3xl">
              Your agency shouldn&apos;t run on ten different tools.
            </h2>
            <div className="text-sm sm:text-base text-[#6B6A65] max-w-3xl space-y-3 leading-relaxed">
              <p>
                Client information lives in spreadsheets. Campaign strategies sit in documents. Creative teams work across separate platforms. Feedback arrives through emails and messages. Tasks get lost between conversations.
              </p>
              <p>
                And somehow, your team is expected to keep everything moving.
              </p>
              <p className="font-medium text-[#111114]">
                The problem isn&apos;t that agencies lack tools. It&apos;s that those tools don&apos;t work together.
              </p>
            </div>
          </div>

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#EAE7DF]">
            {[
              {
                num: "01",
                title: "Disconnected workflows",
                desc: "Your team constantly switches between platforms to get a single campaign completed.",
                bg: "",
              },
              {
                num: "02",
                title: "Scattered client information",
                desc: "Brand guidelines, preferences, campaign history and feedback are spread across different places.",
                bg: "bg-[#FFFFFF]/60",
              },
              {
                num: "03",
                title: "Manual campaign planning",
                desc: "Research, strategy, content ideation and quality checks take time and effort.",
                bg: "md:border-t md:border-[#EAE7DF]",
              },
              {
                num: "04",
                title: "Operational overhead",
                desc: "Managing people, deadlines, client feedback and delivery becomes harder with every new client.",
                bg: "md:border-t md:border-[#EAE7DF] bg-[#FFFFFF]/60",
              },
            ].map((item) => (
              <div key={item.num} className={`p-8 sm:p-10 space-y-3 ${item.bg}`}>
                <span className="inline-block font-mono text-[11px] font-semibold text-[#C93B2B] tracking-wider">
                  {item.num}
                </span>
                <h3 className="font-heading font-bold text-lg text-[#111114] tracking-tight">
                  {item.title}
                </h3>
                <p className="text-sm text-[#6B6A65] leading-relaxed max-w-md">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="px-6 sm:px-10 lg:px-12 py-16 sm:py-24 border-t border-[#EAE7DF] bg-[#101014] text-center relative overflow-hidden">
            <div className="max-w-4xl mx-auto space-y-4">
              <span className="inline-block font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-400 font-semibold">
                THE SHIFT
              </span>
              <p className="font-heading text-2xl sm:text-4xl lg:text-[42px] font-bold tracking-[-0.03em] leading-[1.15] text-white">
                Your agency needs more than another tool.{" "}
                <span className="text-emerald-400">It needs a system that connects the work.</span>
              </p>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            04. PRODUCT INTRODUCTION + LIVE INTERACTIVE WORKSPACE
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="platform" className="py-20 px-6 sm:px-10 lg:px-12 bg-[#FFFFFF] border-b border-[#EAE7DF] relative">
          <div className="absolute -top-2.5 -left-2.5 select-none font-mono text-xs text-[#8C8A84] pointer-events-none">+</div>
          <div className="absolute -top-2.5 -right-2.5 select-none font-mono text-xs text-[#8C8A84] pointer-events-none">+</div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-10">
            <div className="space-y-3 max-w-2xl">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#0F7B6C] font-semibold">
                04 // INTRODUCING BREIVA
              </span>
              <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                One workspace. Your entire agency.
              </h2>
              <div className="space-y-2 text-sm sm:text-base text-[#6B6A65] font-sans leading-relaxed">
                <p>Breiva connects the people, processes and intelligence behind your agency&apos;s work.</p>
                <p>
                  Manage client relationships, develop campaigns, generate creative direction, organize production, collect approvals and manage delivery — through one connected platform.
                </p>
                <p>
                  Instead of coordinating work across disconnected applications, your team can work from a shared operating environment.
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <a
                href="#brand-intelligence"
                className="min-h-[44px] px-6 py-3 rounded-full text-sm font-medium bg-[#111114] text-white hover:bg-[#2F2E2B] btn-press inline-flex items-center gap-2 font-sans"
              >
                <span>Discover the platform</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div id="preview">
            <InteractiveWorkspace
              externalRoute={workspaceRoute}
              externalClient={workspaceClient}
              onTriggerCommandPalette={() => setIsCommandPaletteOpen(true)}
            />
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            05. PRODUCT PILLAR — BRAND INTELLIGENCE
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="brand-intelligence" className="py-20 px-6 sm:px-10 lg:px-12 bg-[#FAF9F6] border-b border-[#EAE7DF] relative">
          <div className="absolute -top-2.5 -left-2.5 select-none font-mono text-xs text-[#8C8A84] pointer-events-none">+</div>
          <div className="absolute -top-2.5 -right-2.5 select-none font-mono text-xs text-[#8C8A84] pointer-events-none">+</div>

          <div className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#0F7B6C] font-semibold">
                  05 // UNDERSTAND BEFORE YOU CREATE
                </span>
                <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                  Every great campaign starts with understanding the brand.
                </h2>
                <p className="text-sm sm:text-base text-[#6B6A65] font-sans leading-relaxed">
                  Every client has a different voice, audience, positioning and creative direction. Breiva helps your team bring client context and brand guidelines into the campaign development process, so content isn&apos;t created in isolation.
                </p>
              </div>

              <div className="flex items-center gap-3 bg-[#FFFFFF] px-3 py-2 rounded-xl border border-[#EAE7DF] shadow-xs">
                <span className="text-xs font-mono text-[#6B6A65]">Live Test:</span>
                <button
                  onClick={() => setViolationTriggered(!violationTriggered)}
                  aria-pressed={violationTriggered}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-medium btn-press cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
                    violationTriggered
                      ? "bg-[#C93B2B] text-white"
                      : "bg-[#111114] text-white hover:bg-[#2F2E2B]"
                  }`}
                >
                  {violationTriggered ? "Restore Clean Proof" : "Inject Rule Violation"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#EAE7DF] bg-[#FFFFFF] divide-y sm:divide-y-0 sm:divide-x divide-[#EAE7DF] rounded-2xl overflow-hidden">
              {[
                { num: "01", text: "Organize client brand information." },
                { num: "02", text: "Define brand voice, tone and audience." },
                { num: "03", text: "Maintain creative guidelines and content restrictions." },
                { num: "04", text: "Bring relevant client context into campaign development." },
              ].map((cap) => (
                <div key={cap.num} className="p-6 space-y-2.5 hover:bg-[#FAF9F6] transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-[#0F7B6C]">{cap.num}</span>
                    <Check className="w-4 h-4 text-[#0F7B6C] shrink-0" />
                  </div>
                  <p className="text-sm font-heading font-semibold text-[#111114] leading-snug">
                    {cap.text}
                  </p>
                </div>
              ))}
            </div>

            {/* Interactive Brand Context Proofreader */}
            <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-[#EAE7DF] bg-[#FFFFFF] shadow-sm overflow-hidden">
              <div className="lg:col-span-5 p-6 bg-[#FAF9F6] border-b lg:border-b-0 lg:border-r border-[#EAE7DF] space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#111114] flex items-center gap-2 font-sans">
                    <Brain className="w-4 h-4 text-[#111114]" />
                    Osteria Solis · Brand Vault
                  </span>
                  <span className="text-[10px] font-mono text-[#0F7B6C] bg-[#DDEDEA] px-2 py-0.5 rounded">
                    Brand Guidelines
                  </span>
                </div>

                <div className="space-y-3">
                  <div
                    className={`p-4 rounded-xl border bg-[#FFFFFF] space-y-1.5 text-xs transition-[border-color,box-shadow] duration-200 ${
                      violationTriggered ? "border-[#C93B2B] ring-1 ring-[#C93B2B]/20" : "border-[#C93B2B]/25"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold text-[#C93B2B] bg-red-50 px-1.5 py-0.5 rounded">
                        Content Restriction
                      </span>
                      <span className="font-mono text-[10px] text-[#8C8A84] tabular-nums">TABOO-04</span>
                    </div>
                    <p className="font-semibold text-[#111114]">
                      Never make medical or therapeutic health claims.
                    </p>
                    <p className="text-[11px] text-[#6B6A65] leading-relaxed">
                      Brand Charter v2.4, p. 11: Frame all ingredients around hearth craft, never medicinal cures.
                    </p>
                  </div>

                  <div
                    className={`p-4 rounded-xl border bg-[#FFFFFF] space-y-1.5 text-xs transition-[border-color,box-shadow] duration-200 ${
                      violationTriggered ? "border-[#C93B2B] ring-1 ring-[#C93B2B]/20" : "border-[#EAE7DF]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold text-[#9A6700] bg-[#FBF3DB] px-1.5 py-0.5 rounded">
                        Creative Guideline
                      </span>
                      <span className="font-mono text-[10px] text-[#8C8A84] tabular-nums">RULE-01</span>
                    </div>
                    <p className="font-semibold text-[#111114]">
                      Never publish percentage discounts on signature tasting dishes.
                    </p>
                    <p className="text-[11px] text-[#6B6A65] leading-relaxed">
                      Owner Notes: Preserve dining positioning; zero coupon percentages.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 p-6 sm:p-8 space-y-5 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[#EAE7DF]">
                    <span className="text-xs font-semibold text-[#111114]">
                      Brand Context Check &amp; Rewrite
                    </span>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold ${
                        violationTriggered
                          ? "bg-red-50 text-[#C93B2B] border border-[#C93B2B]/30"
                          : "bg-[#DDEDEA] text-[#0F7B6C]"
                      }`}
                    >
                      {violationTriggered ? "VIOLATION CAUGHT" : "ON-BRAND"}
                    </span>
                  </div>

                  {violationTriggered ? (
                    <div key="violation" className="space-y-4 toast-enter">
                      <div className="p-4 rounded-xl bg-red-50/50 border border-[#C93B2B]/30 space-y-2 text-xs">
                        <span className="text-[10px] font-mono font-bold text-[#C93B2B] flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Blocked Draft · Matched Against Brand Vault (TABOO-04 &amp; RULE-01):
                        </span>
                        <p className="text-[#111114] text-sm leading-relaxed line-through decoration-[#C93B2B] decoration-2 opacity-80">
                          &quot;Guaranteed 100% cure for inflammation with our wild mushroom reduction — 20% discount this Friday only.&quot;
                        </p>
                      </div>

                      <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#0F7B6C]/35 space-y-2 text-xs">
                        <span className="text-[10px] font-mono font-bold text-[#0F7B6C] flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5" />
                          Compliant Rewrite Ready for Review:
                        </span>
                        <p className="text-[#111114] text-sm leading-relaxed font-medium">
                          &quot;Crafted with wild forest mushrooms, simmered forty-eight hours over oak fire for deep umami richness. Thirty tables served each Friday evening.&quot;
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div key="clean" className="p-5 rounded-xl bg-[#FAF9F6] border border-[#EAE7DF] space-y-3 toast-enter">
                      <span className="text-[10px] font-mono text-[#0F7B6C] flex items-center gap-1.5 font-bold">
                        <Check className="w-3.5 h-3.5" />
                        On-Brand Production Copy
                      </span>
                      <p className="text-[#111114] text-base leading-relaxed font-medium">
                        &quot;Shaved black winter truffles over handmade burrata gnocchi. Thirty limited portions prepared fresh every Friday evening.&quot;
                      </p>
                      <p className="text-xs text-[#6B6A65]">
                        Click &quot;Inject Rule Violation&quot; above to see Breiva catch restricted claims before content reaches review.
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-[#EAE7DF] flex flex-wrap items-center justify-between gap-2 text-xs font-heading font-semibold text-[#111114]">
                  <span>Create for the brand, not just the prompt.</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            06. CAMPAIGN INTELLIGENCE + 10. THE AI ARCHITECTURE
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="campaign-intelligence" className="py-24 px-6 sm:px-10 lg:px-12 bg-[#101014] text-white border-b border-[#26262B] relative">
          <div id="intelligence" className="space-y-12">
            {/* 06. Campaign Intelligence */}
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-semibold">
                  06 // THINK BEYOND THE PROMPT
                </span>
                <h2 className="font-heading text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.035em] text-white leading-[1.08]">
                  Turn market insights into campaign strategies.
                </h2>
                <p className="text-sm sm:text-base text-white/75 font-sans leading-relaxed">
                  A strong campaign needs more than a few AI-generated captions. It needs research, an understanding of the market, strategic direction and creative thinking. Breiva&apos;s Campaign Intelligence workflow brings specialized AI capabilities together to help your team move from research to structured campaign planning.
                </p>
              </div>

              <a
                href="#workflow"
                className="min-h-[44px] px-5 py-2.5 rounded-full text-xs font-medium bg-white text-[#111114] hover:bg-neutral-200 btn-press inline-flex items-center gap-2 font-sans"
              >
                <span>Explore Campaign Intelligence</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#26262B] bg-[#16161C] divide-y sm:divide-y-0 sm:divide-x divide-[#26262B] rounded-2xl overflow-hidden">
              {[
                {
                  num: "01",
                  title: "Market and Trend Research",
                  desc: "Explore relevant market developments, competitors and audience opportunities.",
                },
                {
                  num: "02",
                  title: "Historical Performance Analysis",
                  desc: "Use available campaign performance information to help inform future decisions.",
                },
                {
                  num: "03",
                  title: "Campaign Strategy",
                  desc: "Develop campaign direction based on brand context, research and strategic objectives.",
                },
                {
                  num: "04",
                  title: "Quality Evaluation",
                  desc: "Review campaign output against defined requirements before it moves forward.",
                },
              ].map((item) => (
                <div key={item.num} className="p-6 sm:p-7 space-y-3 hover:bg-[#1C1C24] transition-colors">
                  <span className="inline-block font-mono text-[11px] font-semibold text-emerald-400">
                    {item.num}
                  </span>
                  <h3 className="font-heading font-bold text-base text-white leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-sm text-white/70 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>

            <p className="text-xs font-mono uppercase tracking-wider text-emerald-400">
              Less guesswork. More structured campaign thinking.
            </p>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            07. PRODUCT PILLAR — CAMPAIGN STUDIO
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="campaign-studio" className="py-20 px-6 sm:px-10 lg:px-12 bg-[#FFFFFF] border-b border-[#EAE7DF] relative">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#0F7B6C] font-semibold">
                07 // FROM STRATEGY TO CREATIVE DIRECTION
              </span>
              <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                Turn campaign ideas into content your team can execute.
              </h2>
              <p className="text-sm sm:text-base text-[#6B6A65] leading-relaxed">
                A campaign strategy is only the beginning. Breiva helps transform campaign direction into structured creative deliverables that your team can review, refine and take into production.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 border border-[#EAE7DF] bg-[#FAF9F6] divide-y sm:divide-y-0 divide-[#EAE7DF] rounded-2xl overflow-hidden">
                {[
                  { num: "01", text: "Generate campaign concepts and content ideas." },
                  { num: "02", text: "Develop content plans." },
                  { num: "03", text: "Create social media captions and copy." },
                  { num: "04", text: "Generate video scripts and Reels concepts." },
                  { num: "05", text: "Develop scene-by-scene storyboards." },
                  { num: "06", text: "Refine individual content pieces before production." },
                ].map((cap, idx) => (
                  <div
                    key={cap.num}
                    className={`p-4 sm:p-5 flex items-start gap-3 ${idx % 2 === 1 ? "sm:border-l sm:border-[#EAE7DF]" : ""} ${idx >= 2 ? "border-t border-[#EAE7DF]" : ""}`}
                  >
                    <span className="font-mono text-[11px] font-semibold text-[#0F7B6C] mt-0.5 shrink-0">{cap.num}</span>
                    <span className="text-sm font-medium text-[#111114] leading-snug">{cap.text}</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-l-2 border-[#0F7B6C] pl-4">
                <p className="text-base sm:text-lg font-heading font-bold text-[#111114]">
                  From the first idea to a{" "}
                  <span className="text-[#0F7B6C]">production-ready creative brief.</span>
                </p>
              </div>
            </div>

            <div id="darkroom" className="lg:col-span-6 p-6 rounded-2xl bg-[#FAF9F6] border border-[#EAE7DF] space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-[#0F7B6C] font-semibold flex items-center gap-2">
                  <Film className="w-4 h-4" />
                  PRODUCTION-READY SCRIPTS &amp; TELEPROMPTER
                </span>
                <span className="text-[10px] font-mono text-[#8C8A84]">110–180 WPM · Live Cues</span>
              </div>
              <TeleprompterPreview clientKey="solis" theme="light" compact />
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            08. PRODUCT PILLAR — AGENCY OPERATIONS
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="operations" className="bg-[#FAF9F6] border-b border-[#EAE7DF] relative">
          <div className="px-6 sm:px-10 lg:px-12 pt-18 pb-10 border-b border-[#EAE7DF] space-y-6">
            <div className="space-y-3 max-w-3xl">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B6A65]">
                08 // KEEP THE WORK MOVING
              </span>
              <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                Good campaigns need good operations.
              </h2>
              <p className="text-sm sm:text-base text-[#6B6A65] leading-relaxed">
                Creative work involves more than creating content. People need responsibilities, deadlines and a clear understanding of what happens next. Breiva connects campaign planning with the work your team needs to execute.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border border-[#EAE7DF] bg-[#FFFFFF] rounded-2xl overflow-hidden">
              {[
                { num: "01", text: "Manage multiple clients and projects." },
                { num: "02", text: "Organize team responsibilities." },
                { num: "03", text: "Create and assign tasks." },
                { num: "04", text: "Track work across production stages." },
                { num: "05", text: "Coordinate campaign execution." },
                { num: "06", text: "Keep agency activities organized in one workspace." },
              ].map((cap, idx) => (
                <div
                  key={cap.num}
                  className={`p-5 sm:p-6 space-y-2 border-[#EAE7DF] ${idx >= 3 ? "lg:border-t" : ""} ${idx % 3 !== 0 ? "lg:border-l" : ""} ${idx > 0 ? "border-t lg:border-t-0" : ""}`}
                >
                  <span className="font-mono text-[11px] font-semibold text-[#0F7B6C]">{cap.num}</span>
                  <p className="text-sm font-heading font-semibold text-[#111114] leading-snug">{cap.text}</p>
                </div>
              ))}
            </div>

            <div className="pt-2 border-l-2 border-[#0F7B6C] pl-4">
              <p className="text-base sm:text-lg font-heading font-bold text-[#111114]">
                Give every campaign a clear path{" "}
                <span className="text-[#0F7B6C]">from planning to completion.</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#EAE7DF] bg-[#FFFFFF]">
            {/* Task Dependencies */}
            <div className="p-8 sm:p-10 space-y-5 bg-[#FAF9F6]/50">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-[#111114] font-semibold flex items-center gap-2">
                  {upstreamApproved ? <Unlock className="w-4 h-4 text-[#0F7B6C]" /> : <Lock className="w-4 h-4 text-[#9A6700]" />}
                  PRODUCTION STAGE TRACKING
                </span>
                <span className="text-[10px] font-mono text-[#8C8A84]">Task Dependencies</span>
              </div>

              <div>
                <h3 className="font-heading text-lg font-bold text-[#111114]">
                  Coordinate Tasks Across Production Stages
                </h3>
                <p className="text-[13px] sm:text-sm text-[#6B6A65] mt-1 leading-relaxed">
                  Keep downstream production steps paused until upstream creative direction and sign-off are complete.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#EAE7DF] flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-[10px] font-mono text-[#8C8A84]">STEP 01 · UPSTREAM</span>
                    <p className="font-semibold text-[#111114]">Creative Brief &amp; Compliance Sign-Off</p>
                  </div>
                  <button
                    onClick={() => setUpstreamApproved(!upstreamApproved)}
                    aria-pressed={upstreamApproved}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium btn-press cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
                      upstreamApproved ? "bg-[#DDEDEA] text-[#0F7B6C]" : "bg-[#111114] text-white hover:bg-[#2F2E2B]"
                    }`}
                  >
                    {upstreamApproved ? "✓ Approved" : "Approve Brief"}
                  </button>
                </div>

                <div className="flex justify-center">
                  <div className={`w-0.5 h-4 transition-colors duration-200 ${upstreamApproved ? "bg-[#0F7B6C]" : "bg-[#EAE7DF]"}`} />
                </div>

                <div
                  className={`p-3.5 rounded-xl border transition-[border-color,background-color,opacity,box-shadow] duration-200 text-xs flex items-center justify-between ${
                    upstreamApproved
                      ? "bg-[#FFFFFF] border-[#0F7B6C]/40 shadow-xs"
                      : "bg-[#F3F1EC] border-dashed border-[#EAE7DF] opacity-65"
                  }`}
                >
                  <div>
                    <span className="text-[10px] font-mono text-[#8C8A84]">STEP 02 · DOWNSTREAM</span>
                    <p className="font-semibold text-[#111114]">Carousel Design &amp; Calendar Queue</p>
                  </div>
                  {upstreamApproved ? (
                    <span className="text-[10px] font-mono text-[#0F7B6C] bg-[#DDEDEA] px-2 py-0.5 rounded font-semibold">
                      Unlocked
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono text-[#8C8A84] bg-[#FFFFFF] px-2 py-0.5 rounded flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Locked
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Role Permissions */}
            <div className="p-8 sm:p-10 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-[#111114] font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4" />
                  ROLE-BASED TEAM ACCESS
                </span>

                <div className="flex items-center bg-[#FAF9F6] border border-[#EAE7DF] rounded-lg p-0.5 text-[10px] font-mono">
                  <button
                    onClick={() => setRbacRole("owner")}
                    aria-pressed={rbacRole === "owner"}
                    className={`px-2 py-1 rounded cursor-pointer btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
                      rbacRole === "owner" ? "bg-[#111114] text-white font-semibold" : "text-[#6B6A65] hover:text-[#111114]"
                    }`}
                  >
                    Agency Owner
                  </button>
                  <button
                    onClick={() => setRbacRole("freelancer")}
                    aria-pressed={rbacRole === "freelancer"}
                    className={`px-2 py-1 rounded cursor-pointer btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
                      rbacRole === "freelancer" ? "bg-[#111114] text-white font-semibold" : "text-[#6B6A65] hover:text-[#111114]"
                    }`}
                  >
                    Freelance Editor
                  </button>
                </div>
              </div>

              <div>
                <h3 className="font-heading text-lg font-bold text-[#111114]">
                  Organize Team Responsibilities Safely
                </h3>
                <p className="text-[13px] sm:text-sm text-[#6B6A65] mt-1 leading-relaxed">
                  Bring editors, designers, and specialists into specific client deliverables while keeping billing and other client accounts scoped appropriately.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#EAE7DF] space-y-3 text-xs font-mono">
                <div className="flex items-center justify-between text-[11px] pb-2.5 border-b border-[#EAE7DF]">
                  <span className="text-[#6B6A65]">Billing &amp; Agency Margins</span>
                  {rbacRole === "owner" ? (
                    <span className="text-[#111114] font-semibold tabular-nums flex items-center gap-1.5">
                      <Eye className="w-3 h-3 text-[#0F7B6C]" /> Visible to Owner
                    </span>
                  ) : (
                    <span className="text-[#C93B2B] bg-red-50 px-1.5 py-0.5 rounded flex items-center gap-1 text-[10px]">
                      <EyeOff className="w-3 h-3" /> [RESTRICTED · OWNER ONLY]
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] pb-2.5 border-b border-[#EAE7DF]">
                  <span className="text-[#6B6A65]">Client Scope</span>
                  {rbacRole === "owner" ? (
                    <span className="text-[#111114] font-semibold">All Agency Clients</span>
                  ) : (
                    <span className="text-[#C93B2B] bg-red-50 px-1.5 py-0.5 rounded flex items-center gap-1 text-[10px]">
                      <EyeOff className="w-3 h-3" /> [SCOPED TO ASSIGNED TASKS]
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#6B6A65]">Assigned Deliverable</span>
                  <span className="text-[#0F7B6C] font-semibold">Winter Tasting Reel Cut · Due Fri</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            09. PRODUCT PILLAR — CLIENT APPROVALS AND DELIVERY
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="approvals" className="py-20 px-6 sm:px-10 lg:px-12 bg-[#FFFFFF] border-b border-[#EAE7DF] relative">
          <div id="signoff" className="space-y-8">
            <div className="max-w-3xl space-y-3">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#0F7B6C] font-semibold">
                09 // COLLABORATION WITHOUT THE CHAOS
              </span>
              <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                Get work reviewed. Get feedback. Keep moving.
              </h2>
              <p className="text-sm sm:text-base text-[#6B6A65] font-sans leading-relaxed">
                Client communication shouldn&apos;t become another production bottleneck. Breiva provides a straightforward approval workflow that allows clients to review shared work without navigating a complicated platform.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 border border-[#EAE7DF] bg-[#FAF9F6] divide-y sm:divide-y-0 sm:divide-x divide-[#EAE7DF] rounded-2xl overflow-hidden">
              {[
                { num: "01", text: "Share content through secure review links." },
                { num: "02", text: "Allow clients to approve or request changes." },
                { num: "03", text: "Keep feedback connected to the relevant work." },
                { num: "04", text: "Move approved work into the next production or publishing stage." },
                { num: "05", text: "Manage social media publishing through supported integrations." },
              ].map((cap) => (
                <div key={cap.num} className="p-5 space-y-2 hover:bg-[#FFFFFF] transition-colors">
                  <span className="font-mono text-[11px] font-semibold text-[#0F7B6C]">{cap.num}</span>
                  <p className="text-sm font-medium text-[#111114] leading-snug">{cap.text}</p>
                </div>
              ))}
            </div>

            <div className="relative flex flex-col lg:flex-row items-center lg:items-stretch justify-center pt-4">
              <div className="w-full lg:w-[58%] rounded-2xl border border-[#EAE7DF] bg-[#FAF9F6] p-6 sm:p-10 lg:pr-24 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="p-5 rounded-xl bg-[#FFFFFF] border border-[#EAE7DF] space-y-3.5">
                    <div className="flex items-center justify-between pb-3 border-b border-[#EAE7DF]">
                      <span className="text-xs font-semibold text-[#111114]">
                        Agency Desktop · Approval Receiver
                      </span>
                      <span className="text-[10px] font-mono text-[#0F7B6C] flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#0F7B6C] motion-safe:animate-pulse" />
                        Live Sync Connected
                      </span>
                    </div>
                    <div className="space-y-2 text-xs font-mono">
                      <div className="flex justify-between">
                        <span className="text-[#8C8A84]">Client Brand</span>
                        <span className="text-[#111114] font-semibold">Linden &amp; Clay</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#8C8A84]">Review Link</span>
                        <span className="text-[#0F7B6C]">breiva.vercel.app/review/rk_52b19a</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#8C8A84]">Publishing Integration</span>
                        <span className="text-[#111114]">Supported Meta Workflows</span>
                      </div>
                    </div>
                  </div>

                  {showDesktopToast ? (
                    <div className="p-4 rounded-xl bg-[#111114] text-white shadow-xl border border-neutral-800 space-y-1.5 toast-enter">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Client Approved · Ready for Publishing
                        </span>
                        <span className="text-white/50">Just now</span>
                      </div>
                      <p className="text-xs text-white/90">
                        Linden &amp; Clay signed off on Botanical Elixir Batch 09 Carousel.
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl border border-dashed border-[#EAE7DF] bg-[#FFFFFF] text-xs font-mono text-[#8C8A84]">
                      Slide the sign-off bar on the phone preview to trigger live desktop approval...
                    </div>
                  )}

                  {/* Community Inbox snippet */}
                  <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#EAE7DF] space-y-2 text-xs">
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#8C8A84]">
                      <span className="flex items-center gap-1.5 text-[#0F7B6C] font-semibold">
                        <MessagesSquare className="w-3.5 h-3.5" />
                        SUPPORTED META ENGAGEMENT
                      </span>
                      <span>@rohan_mehta</span>
                    </div>
                    <p className="font-semibold text-[#111114]">
                      &quot;Is the Botanical Elixir safe for sensitive skin, and when does Batch 09 ship?&quot;
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[#6B6A65] truncate">
                        Reply: &quot;Yes—formulated for sensitive skin. Batch 09 ships Friday!&quot;
                      </span>
                      <button
                        onClick={() => setCrmReplied(!crmReplied)}
                        aria-pressed={crmReplied}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono font-medium cursor-pointer btn-press shrink-0 ${
                          crmReplied ? "bg-[#DDEDEA] text-[#0F7B6C]" : "bg-[#111114] text-white hover:bg-[#2F2E2B]"
                        }`}
                      >
                        {crmReplied ? "✓ Sent" : "Send Reply"}
                      </button>
                    </div>
                  </div>
                </div>

                {mobileApproved && (
                  <div>
                    <button
                      onClick={handleResetApproval}
                      className="text-xs font-mono text-[#6B6A65] hover:text-[#111114] inline-flex items-center gap-1.5 cursor-pointer btn-press rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Sign-Off Demo
                    </button>
                  </div>
                )}
              </div>

              {/* Mobile Review Frame */}
              <div className="w-full max-w-[290px] lg:-ml-14 -mt-6 lg:mt-4 lg:mb-4 z-10 bg-[#FFFFFF] rounded-[34px] border-4 border-[#111114] shadow-[0_24px_60px_-15px_rgba(17,17,20,0.20)] p-4 space-y-3.5">
                <div className="w-20 h-3 bg-[#111114] rounded-full mx-auto" />

                <div className="text-center space-y-0.5">
                  <span className="text-[9px] font-mono text-[#8C8A84] uppercase">Review Room · Linden &amp; Clay</span>
                  <p className="text-xs font-heading font-bold text-[#111114]">Botanical Elixir Batch 09</p>
                </div>

                <div className="relative aspect-[4/4.6] w-full rounded-xl overflow-hidden border border-[#EAE7DF]">
                  <img
                    src="/landing/linden-elixir.jpg"
                    alt="Linden and Clay Botanical Elixir Proof"
                    className="w-full h-full object-cover landing-photo-zoom"
                  />
                  <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#111114]/80 text-white text-[9px] font-mono">
                    SLIDE 1 / 5
                  </div>
                  <div className="absolute bottom-2 inset-x-2 p-2 rounded-lg bg-[#111114]/85 text-white text-[10px] leading-snug">
                    Cold-pressed squalane poured into 100% recyclable amber glass.
                  </div>
                </div>

                {mobileApproved ? (
                  <div className="p-3 rounded-xl bg-[#DDEDEA] border border-[#0F7B6C]/35 text-center space-y-0.5 toast-enter">
                    <p className="text-xs font-bold text-[#0F7B6C] flex items-center justify-center gap-1.5">
                      <Check className="w-3.5 h-3.5" />
                      Approved &amp; Signed
                    </p>
                    <p className="text-[9px] font-mono text-[#0F7B6C]">Moved to Publishing Stage</p>
                  </div>
                ) : (
                  <div className="relative h-10 rounded-xl bg-[#F3F1EC] border border-[#EAE7DF] flex items-center px-1 overflow-hidden">
                    <div
                      className="absolute inset-0 bg-[#0F7B6C]/15 origin-left pointer-events-none"
                      style={{ transform: `scaleX(${slideProgress / 100})` }}
                    />
                    <span className="w-full text-center text-[11px] font-mono text-[#6B6A65] pointer-events-none select-none z-0">
                      Slide or Click to Approve →
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={slideProgress}
                      onChange={(e) => handleSlideChange(Number(e.target.value))}
                      onPointerUp={(e) => {
                        const val = Number((e.target as HTMLInputElement).value);
                        if (val > 0) {
                          triggerApproval();
                        }
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                      aria-label="Slide to Approve Deliverable"
                    />
                    <div
                      className="w-8 h-8 rounded-lg bg-[#111114] text-white flex items-center justify-center shadow-xs pointer-events-none transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] z-10 shrink-0"
                      style={{ transform: `translateX(${Math.round((slideProgress / 100) * 192)}px)` }}
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-[#EAE7DF] flex items-center justify-center sm:justify-start">
              <p className="text-base sm:text-xl font-heading font-bold text-[#111114] tracking-tight">
                Less chasing. Clearer feedback.{" "}
                <span className="text-[#0F7B6C]">Smoother delivery.</span>
              </p>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            11. CONNECTED CAMPAIGN WORKFLOW
           ═══════════════════════════════════════════════════════════════════════ */}
        <section
          id="workflow"
          style={STONE_GRAIN_STYLE}
          className="py-20 px-6 sm:px-10 lg:px-12 bg-[#F3F1EC] border-b border-[#EAE7DF] relative"
        >
          <div className="space-y-8">
            <div className="max-w-3xl space-y-3">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B6A65]">
                10 // FROM BRIEF TO DELIVERY
              </span>
              <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                Every stage of the campaign connects.
              </h2>
              <p className="text-sm sm:text-base text-[#6B6A65] leading-relaxed">
                A campaign shouldn&apos;t become a collection of disconnected tasks. Breiva brings the different stages of campaign execution into one workflow, helping your team maintain continuity from the initial brief through to delivery.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 border border-[#EAE7DF] bg-[#FFFFFF] divide-y sm:divide-y-0 sm:divide-x divide-[#EAE7DF]">
              {[
                { num: "01", title: "Understand", desc: "Organize client information, brand guidelines and campaign objectives." },
                { num: "02", title: "Research", desc: "Explore the market, competitors and campaign opportunities." },
                { num: "03", title: "Strategize", desc: "Develop a structured campaign direction." },
                { num: "04", title: "Create", desc: "Build content concepts, scripts, copy and storyboards." },
                { num: "05", title: "Execute", desc: "Turn campaign deliverables into actionable team tasks." },
                { num: "06", title: "Approve", desc: "Collect client feedback and approvals." },
                { num: "07", title: "Deliver", desc: "Move approved work into supported publishing and delivery workflows." },
              ].map((step) => (
                <div key={step.num} className="p-5 space-y-2">
                  <span className="font-mono text-[11px] text-[#0F7B6C] font-semibold">{step.num}</span>
                  <h3 className="font-heading font-bold text-sm text-[#111114]">{step.title}</h3>
                  <p className="text-xs text-[#6B6A65] leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>

            <div className="pt-2 border-l-2 border-[#0F7B6C] pl-4">
              <p className="text-base sm:text-xl font-heading font-bold text-[#111114] tracking-tight">
                One connected workflow.{" "}
                <span className="text-[#0F7B6C]">From the first idea to the final deliverable.</span>
              </p>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            12. BUILT FOR MARKETING AGENCIES + 13. THE OUTCOME
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="solutions" className="py-20 px-6 sm:px-10 lg:px-12 bg-[#FFFFFF] border-b border-[#EAE7DF] relative">
          <div className="space-y-12">
            <div className="max-w-3xl space-y-3">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B6A65]">
                12 // DESIGNED AROUND HOW AGENCIES WORK
              </span>
              <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                Whether you&apos;re building campaigns or managing a growing client roster, Breiva keeps your agency connected.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border border-[#EAE7DF] divide-y md:divide-y-0 md:divide-x divide-[#EAE7DF] bg-[#FAF9F6]">
              {[
                {
                  title: "Social Media Marketing Agencies",
                  desc: "Plan social campaigns, develop creative content, coordinate production and manage client approvals.",
                },
                {
                  title: "Digital Marketing Agencies",
                  desc: "Bring campaign planning, content workflows and client delivery into a shared operating environment.",
                },
                {
                  title: "Creative & Content Agencies",
                  desc: "Turn creative direction into structured deliverables and keep the production process organized.",
                },
                {
                  title: "Growing Marketing Teams",
                  desc: "Coordinate clients, people and campaign work without relying on disconnected processes.",
                },
              ].map((card) => (
                <div key={card.title} className="p-6 space-y-2">
                  <h3 className="font-heading font-bold text-sm text-[#111114]">{card.title}</h3>
                  <p className="text-xs text-[#6B6A65] leading-relaxed">{card.desc}</p>
                </div>
              ))}
            </div>

            {/* 13. THE OUTCOME */}
            <div className="pt-12 border-t border-[#EAE7DF] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-3">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#0F7B6C] font-semibold">
                  13 // BUILT FOR BETTER AGENCY OPERATIONS
                </span>
                <h2 className="font-heading text-3xl font-bold tracking-[-0.03em] text-[#111114]">
                  Spend less time coordinating the work. More time creating it.
                </h2>
                <p className="text-sm text-[#6B6A65] leading-relaxed">
                  Breiva brings the operational and creative sides of agency work together. Give your team a clearer picture of client work, campaign progress and production responsibilities. Build a more connected way of working as your agency grows.
                </p>
              </div>

              <div className="lg:col-span-6 space-y-3">
                {[
                  "A clearer view of every client and campaign.",
                  "A connected path from strategy to execution.",
                  "A shared workspace for people, processes and delivery.",
                ].map((benefit) => (
                  <div key={benefit} className="p-4 rounded-xl bg-[#FAF9F6] border border-[#EAE7DF] flex items-center gap-3 text-sm font-medium text-[#111114]">
                    <CheckCircle2 className="w-4 h-4 text-[#0F7B6C] shrink-0" />
                    <span>{benefit}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            14. PRICING INTRODUCTION
           ═══════════════════════════════════════════════════════════════════════ */}
        <section
          id="pricing"
          style={STONE_GRAIN_STYLE}
          className="py-20 px-6 sm:px-10 lg:px-12 bg-[#F3F1EC] border-b border-[#EAE7DF] relative"
        >
          <div className="max-w-4xl space-y-8">
            <div className="space-y-3">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B6A65]">
                14 // SIMPLE, TRANSPARENT PRICING
              </span>
              <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                Everything your team needs. One workspace.
              </h2>
              <p className="text-sm sm:text-base text-[#6B6A65] font-sans leading-relaxed max-w-2xl">
                Bring your clients, campaigns and team into one operating environment. Use AI credits for campaign intelligence and content generation, with pricing designed around your agency&apos;s usage rather than the number of people on your team.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 border border-[#EAE7DF] bg-[#FFFFFF] divide-y md:divide-y-0 md:divide-x divide-[#EAE7DF]">
              <div className="p-6 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#0F7B6C] font-semibold">
                  Workspace Coordination
                </span>
                <p className="text-2xl font-heading font-bold text-[#111114]">0 Credits</p>
                <p className="text-xs text-[#6B6A65] leading-relaxed">
                  Team collaboration, task management, client review links, manual edits and supported publishing do not consume AI credits.
                </p>
              </div>

              <div className="p-6 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#9A6700] font-semibold">
                  AI Operations &amp; Renders
                </span>
                <p className="text-2xl font-heading font-bold text-[#111114]">5 Credits / Asset</p>
                <p className="text-xs text-[#6B6A65] leading-relaxed">
                  New agency workspaces start with 1,000 credits. Visual asset generation consumes 5 credits per rendered asset; other AI usage follows active workspace rules.
                </p>
              </div>

              <div className="p-6 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#111114] font-semibold">
                  Credit Top-Up Packs
                </span>
                <p className="text-2xl font-heading font-bold text-[#111114]">$49 – $179</p>
                <p className="text-xs text-[#6B6A65] leading-relaxed">
                  Available in-app packs: +10,000 credits ($49), +25,000 credits ($99), and +50,000 credits ($179). Final subscription tiers are shared during onboarding.
                </p>
              </div>
            </div>

            <div>
              <Link
                href="/waitlist"
                className="min-h-[44px] px-6 py-3 rounded-full text-sm font-medium bg-[#111114] text-white hover:bg-[#2F2E2B] btn-press inline-flex items-center gap-2 font-sans"
              >
                <span>Explore pricing</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            15. FAQ
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="faq" className="py-20 px-6 sm:px-10 lg:px-12 bg-[#FFFFFF] border-b border-[#EAE7DF] relative">
          <div className="max-w-3xl space-y-8">
            <div className="space-y-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B6A65]">
                15 // FREQUENTLY ASKED QUESTIONS
              </span>
              <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114]">
                Everything you need to know about Breiva.
              </h2>
            </div>

            <div className="border border-[#EAE7DF] divide-y divide-[#EAE7DF] rounded-2xl overflow-hidden">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.q} className="bg-[#FFFFFF]">
                    <button
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                    >
                      <span className="font-heading font-semibold text-sm text-[#111114]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#6B6A65] shrink-0 transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 text-xs sm:text-sm text-[#6B6A65] leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            16. FINAL CTA
           ═══════════════════════════════════════════════════════════════════════ */}
        <section id="closing" className="py-20 px-6 sm:px-10 lg:px-12 text-center bg-[#FAF9F6] relative">
          <div className="max-w-3xl mx-auto space-y-6">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B6A65]">
              YOUR AGENCY. ONE CONNECTED WORKSPACE.
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[-0.035em] text-[#111114] leading-[1.08]">
              It&apos;s time to rethink how your agency works.
            </h2>
            <p className="text-sm sm:text-base text-[#6B6A65] max-w-2xl mx-auto leading-relaxed font-sans">
              Bring campaign intelligence, content production, team operations and client delivery together. Stop managing disconnected workflows. Start running your agency with Breiva.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href="/waitlist"
                className="min-h-[44px] px-6 py-3 rounded-full text-sm font-medium bg-[#111114] text-white hover:bg-[#2F2E2B] btn-press flex items-center gap-2 font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] focus-visible:ring-offset-2"
              >
                <span>Get started</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#platform"
                className="min-h-[44px] px-6 py-3 rounded-full text-sm font-medium bg-[#FFFFFF] border border-[#EAE7DF] text-[#111114] hover:bg-[#F3F1EC] btn-press flex items-center font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] focus-visible:ring-offset-2"
              >
                Explore Breiva
              </a>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════════
            FOOTER
           ═══════════════════════════════════════════════════════════════════════ */}
        <footer className="py-12 px-6 sm:px-10 lg:px-12 border-t border-[#EAE7DF] bg-[#FFFFFF] text-xs text-[#6B6A65]">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
            <div className="space-y-2">
              <span className="font-heading font-bold text-sm text-[#111114]">Breiva</span>
              <p className="text-[11px] leading-relaxed font-sans text-[#111114] font-medium">
                The AI Operating System for Marketing Agencies.
              </p>
              <p className="text-[11px] leading-relaxed font-sans">
                Plan, create, manage and deliver campaigns in one connected workspace.
              </p>
            </div>

            <div className="space-y-1.5 font-sans">
              <p className="font-semibold text-[#111114]">Platform</p>
              <p><a href="#platform" className="nav-link-underline hover:text-[#111114]">Overview</a></p>
              <p><a href="#campaign-intelligence" className="nav-link-underline hover:text-[#111114]">Campaign Intelligence</a></p>
              <p><a href="#campaign-studio" className="nav-link-underline hover:text-[#111114]">Campaign Studio</a></p>
              <p><a href="#operations" className="nav-link-underline hover:text-[#111114]">Agency Operations</a></p>
              <p><a href="#approvals" className="nav-link-underline hover:text-[#111114]">Client Approvals</a></p>
            </div>

            <div className="space-y-1.5 font-sans">
              <p className="font-semibold text-[#111114]">Company</p>
              <p><a href="#solutions" className="nav-link-underline hover:text-[#111114]">About</a></p>
              <p><Link href="/waitlist" className="nav-link-underline hover:text-[#111114]">Contact</Link></p>
              <p><a href="#pricing" className="nav-link-underline hover:text-[#111114]">Pricing</a></p>
            </div>

            <div className="space-y-1.5 font-sans">
              <p className="font-semibold text-[#111114]">Resources</p>
              <p><a href="#faq" className="nav-link-underline hover:text-[#111114]">Help Center</a></p>
              <p><a href="#workflow" className="nav-link-underline hover:text-[#111114]">Documentation</a></p>
              <p><Link href="/privacy" className="nav-link-underline hover:text-[#111114]">Privacy Policy</Link></p>
              <p><Link href="/terms" className="nav-link-underline hover:text-[#111114]">Terms of Service</Link></p>
            </div>
          </div>

          <div className="pt-6 border-t border-[#EAE7DF] flex flex-wrap items-center justify-between gap-4 font-mono text-[11px]">
            <span>© Breiva. All rights reserved.</span>
            <span className="text-[#0F7B6C] font-mono text-[10px]">All Systems Operational</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
