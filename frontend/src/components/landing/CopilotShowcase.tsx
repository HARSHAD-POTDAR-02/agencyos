"use client";

import React, { useState } from "react";
import {
  Sparkles,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Database,
  Eye,
  RotateCcw,
} from "lucide-react";

type PromptKey = "triage" | "lock" | "delete";

interface Scenario {
  key: PromptKey;
  prompt: string;
  focusLabel: string;
  focusType: string;
  heading: string;
  bullets: string[];
  linkLabel?: string;
  action?: {
    tier: "tier1" | "tier2";
    title: string;
    summary: string;
    confirmLabel: string;
    doneText: string;
    cancelText: string;
  };
}

const SCENARIOS: Scenario[] = [
  {
    key: "triage",
    prompt: "What needs my attention today?",
    focusLabel: "Agency Workspace",
    focusType: "overview",
    heading: "Priority Queue (3)",
    bullets: [
      "Osteria Solis: Winter Truffle carousel is waiting for client review.",
      "Linden & Clay: Brand guidelines aren't locked yet (blocks campaign QA).",
      "2 overdue reel tasks are unassigned in To Do.",
    ],
    linkLabel: "Open Tasks Kanban",
  },
  {
    key: "lock",
    prompt: "Lock brand guidelines for Osteria Solis",
    focusLabel: "Osteria Solis",
    focusType: "client",
    heading: "Ready to lock brand guidelines",
    bullets: [
      "All future drafts, scripts, and QA checks will enforce Osteria Solis rules.",
      "Click Confirm below to save this change.",
    ],
    action: {
      tier: "tier1",
      title: "Lock Brand Guidelines · Osteria Solis",
      summary: "Sets Brand Profile v2.4 to Confirmed and records you as approver.",
      confirmLabel: "Confirm",
      doneText: "Locked & confirmed Brand Guidelines for Osteria Solis.",
      cancelText: "Cancelled — nothing was changed.",
    },
  },
  {
    key: "delete",
    prompt: "Delete the draft sprint 'Old Q3 Test'",
    focusLabel: "Old Q3 Test",
    focusType: "campaign",
    heading: "High-risk action requires confirmation",
    bullets: [
      "Deleting a campaign sprint permanently removes its draft deliverables.",
      "Only owners and managers can confirm destructive actions.",
    ],
    action: {
      tier: "tier2",
      title: "Delete Campaign · Old Q3 Test",
      summary: "Permanent action. This cannot be undone after confirmation.",
      confirmLabel: "Confirm Delete",
      doneText: "Deleted draft campaign 'Old Q3 Test'.",
      cancelText: "Cancelled — campaign kept safe.",
    },
  },
];

export function CopilotShowcase() {
  const [activeKey, setActiveKey] = useState<PromptKey>("lock");
  const [actionState, setActionState] = useState<Record<PromptKey, "idle" | "done" | "cancelled">>({
    triage: "idle",
    lock: "idle",
    delete: "idle",
  });

  const scenario = SCENARIOS.find((s) => s.key === activeKey) ?? SCENARIOS[0];
  const currentState = actionState[activeKey];

  const handleAction = (next: "done" | "cancelled") => {
    setActionState((prev) => ({ ...prev, [activeKey]: next }));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Prompt Picker & Trust Guarantees */}
      <div className="lg:col-span-5 space-y-5">
        <div className="space-y-2.5">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#6B6A65] font-semibold">
            Try a real command
          </p>
          {SCENARIOS.map((item) => {
            const isSelected = item.key === activeKey;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveKey(item.key)}
                aria-pressed={isSelected}
                className={`w-full text-left px-4 py-3.5 rounded-xl border transition-[border-color,background-color,box-shadow] duration-150 flex items-center justify-between gap-3 cursor-pointer btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
                  isSelected
                    ? "bg-[#111114] text-white border-[#111114] shadow-sm"
                    : "bg-[#FFFFFF] text-[#111114] border-[#EAE7DF] hover:border-[#111114]/35"
                }`}
              >
                <span className="text-sm font-medium leading-snug">
                  &ldquo;{item.prompt}&rdquo;
                </span>
                <ArrowRight
                  className={`w-4 h-4 shrink-0 ${isSelected ? "text-emerald-400" : "text-[#8C8A84]"}`}
                />
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3 pt-1">
          {[
            {
              icon: Database,
              title: "Persistent Memory",
              desc: "Remembers threads across refreshes and resolves “it” or “that task.”",
            },
            {
              icon: Eye,
              title: "Page & Entity Focus",
              desc: "Automatically knows which client, task, campaign, or deliverable you’re viewing.",
            },
            {
              icon: ShieldCheck,
              title: "Permission Before Action",
              desc: "Every edit waits for a Confirm click; destructive actions show an extra warning.",
            },
          ].map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#EAE7DF] flex items-start gap-3"
            >
              <span className="w-7 h-7 rounded-lg bg-[#FFFFFF] border border-[#EAE7DF] flex items-center justify-center text-[#0F7B6C] shrink-0">
                <Icon className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-heading font-bold text-[#111114]">{title}</p>
                <p className="text-xs text-[#6B6A65] leading-relaxed mt-0.5">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right: Interactive Mock Drawer */}
      <div className="lg:col-span-7">
        <div className="rounded-2xl border border-[#EAE7DF] bg-[#FFFFFF] shadow-[0_20px_50px_-15px_rgba(17,17,20,0.10)] overflow-hidden">
          {/* Drawer Header */}
          <div className="px-5 py-3.5 border-b border-[#EAE7DF] bg-[#FAF9F6] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#111114] text-emerald-400 flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-heading font-bold text-[#111114] leading-tight">
                  Breiva Copilot
                </p>
                <p className="text-[11px] text-[#6B6A65] leading-tight">
                  Asks permission before every change
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <kbd className="px-2 py-0.5 rounded bg-[#FFFFFF] border border-[#EAE7DF] text-[11px] font-mono text-[#111114]">
                ⌘J
              </kbd>
              {currentState !== "idle" && (
                <button
                  type="button"
                  onClick={() => setActionState((prev) => ({ ...prev, [activeKey]: "idle" }))}
                  aria-label="Reset demo card"
                  className="p-1.5 rounded-lg text-[#6B6A65] hover:bg-[#EAE7DF]/60 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Active Entity Focus Pill */}
          <div className="px-5 py-2 border-b border-[#EAE7DF] bg-[#F3F1EC]/60 flex items-center gap-2 text-[11px]">
            <span className="font-mono uppercase tracking-wider font-semibold text-[#0F7B6C]">
              Focus ({scenario.focusType}):
            </span>
            <span className="font-medium text-[#111114] truncate">{scenario.focusLabel}</span>
          </div>

          {/* Conversation Body */}
          <div className="p-5 sm:p-6 space-y-4">
            {/* User Prompt */}
            <div className="flex justify-end">
              <div className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-sm bg-[#111114] text-white text-xs sm:text-sm leading-relaxed">
                {scenario.prompt}
              </div>
            </div>

            {/* Assistant Structured Markdown Reply */}
            <div key={scenario.key} className="space-y-3 toast-enter">
              <div className="p-4 rounded-2xl rounded-bl-sm bg-[#FAF9F6] border border-[#EAE7DF] space-y-2">
                <p className="text-xs font-heading font-bold text-[#111114]">
                  {scenario.heading}
                </p>
                <ul className="list-disc pl-4 space-y-1.5 text-xs text-[#2D2D2D] leading-relaxed">
                  {scenario.bullets.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>

              {scenario.linkLabel && (
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F3F1EC] text-[#0F7B6C] border border-[#EAE7DF]">
                    <span>{scenario.linkLabel}</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              )}

              {/* Permission Confirmation Card */}
              {scenario.action && (
                <div
                  className={`rounded-xl p-4 border space-y-3 ${
                    scenario.action.tier === "tier2"
                      ? "bg-[#FDF2F2] border-[#C93B2B]/35"
                      : "bg-[#FFFFFF] border-[#EAE7DF] shadow-xs"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {scenario.action.tier === "tier2" ? (
                      <AlertTriangle className="w-4 h-4 text-[#C93B2B] shrink-0 mt-0.5" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-[#0F7B6C] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-heading font-bold text-[#111114]">
                        {scenario.action.title}
                      </p>
                      <p className="text-xs text-[#6B6A65] mt-0.5 leading-snug">
                        {scenario.action.summary}
                      </p>
                    </div>
                  </div>

                  {currentState === "idle" ? (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleAction("cancelled")}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#6B6A65] hover:bg-[#F3F1EC] cursor-pointer btn-press"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction("done")}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer btn-press ${
                          scenario.action.tier === "tier2"
                            ? "bg-[#C93B2B] hover:bg-[#A82E20] text-white"
                            : "bg-[#111114] hover:bg-[#2F2E2B] text-white"
                        }`}
                      >
                        {scenario.action.confirmLabel}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.06] text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          currentState === "done" ? "text-[#0F7B6C]" : "text-[#6B6A65]"
                        }`}
                      >
                        {currentState === "done" && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                        <span>
                          {currentState === "done"
                            ? scenario.action.doneText
                            : scenario.action.cancelText}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setActionState((prev) => ({ ...prev, [activeKey]: "idle" }))
                        }
                        className="text-[11px] font-mono text-[#6B6A65] hover:text-[#111114] underline cursor-pointer shrink-0"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Footer Bar */}
          <div className="px-5 py-3 border-t border-[#EAE7DF] bg-[#FAF9F6] flex items-center justify-between text-[11px] font-mono text-[#6B6A65]">
            <span>Asks permission before every change</span>
            <span className="text-[#0F7B6C] font-semibold">Live in Breiva</span>
          </div>
        </div>
      </div>
    </div>
  );
}
