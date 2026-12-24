"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Sparkles,
  X,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { copilotApi, CopilotActiveSubject, CopilotLink, CopilotPendingAction } from "@/lib/api";
import { MarkdownRenderer } from "@/components/common/MarkdownRenderer";

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  links?: CopilotLink[];
  pending_actions?: CopilotPendingAction[];
}

function getStarterPrompts(pathname: string): string[] {
  if (pathname.startsWith("/tasks")) {
    return [
      "Show me all overdue tasks",
      "Which tasks are unassigned?",
      "Help me reschedule a task",
    ];
  }
  if (pathname.startsWith("/clients")) {
    return [
      "Which clients still need setup?",
      "Create a new client workspace",
      "What's waiting for client approval?",
    ];
  }
  if (pathname.startsWith("/approvals")) {
    return [
      "Summarize pending client approvals",
      "Show overdue tasks blocking delivery",
      "What needs my attention today?",
    ];
  }
  return [
    "What needs my attention today?",
    "Which clients are missing setup?",
    "Show overdue or unassigned tasks",
  ];
}

export function CopilotDrawer() {
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const { token, activeAgencyId, agencies, user } = useAuth();
  const effectiveAgencyId = activeAgencyId || (agencies.length > 0 ? agencies[0].agency_id : null);

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [activeSubject, setActiveSubject] = useState<CopilotActiveSubject | null>(null);
  const [hydratedAgencyId, setHydratedAgencyId] = useState<string | null>(null);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<Record<string, Record<string, string>>>({});
  const [actionStatus, setActionStatus] = useState<Record<string, { state: "done" | "cancelled" | "error"; text: string; href?: string }>>({});
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Listen for Header button & Cmd/Ctrl+J shortcut
  useEffect(() => {
    const onToggle = () => setIsOpen((prev) => !prev);
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener("agencyos:toggle-copilot", onToggle);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("agencyos:toggle-copilot", onToggle);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [isOpen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, actionStatus]);

  // Reset & hydrate persistent thread memory per agency
  useEffect(() => {
    if (!isOpen || !token || !effectiveAgencyId || hydratedAgencyId === effectiveAgencyId) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await copilotApi.getThread(effectiveAgencyId, token);
        if (cancelled) return;
        setThreadId(res.thread_id || null);
        setActiveSubject(res.active_subject || null);
        setMessages(
          (res.messages || []).map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            links: m.links || [],
            pending_actions: m.pending_actions || [],
          }))
        );
      } catch {
        // Keep drawer usable even if thread hydration fails
      } finally {
        if (!cancelled) setHydratedAgencyId(effectiveAgencyId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, token, effectiveAgencyId, hydratedAgencyId]);

  const extractEntityContext = () => {
    const clientMatch = pathname.match(/^\/clients\/([0-9a-f-]{36})/i);
    const taskMatch = pathname.match(/^\/tasks\/([0-9a-f-]{36})/i);
    const uuidRe = /^[0-9a-f-]{36}$/i;
    const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const qClient = params?.get("client_id") || params?.get("client");
    const qCampaign = params?.get("campaign_id") || params?.get("campaign");
    const qDeliverable = params?.get("deliverable_id") || params?.get("deliverable");
    return {
      client_id: clientMatch ? clientMatch[1] : qClient && uuidRe.test(qClient) ? qClient : undefined,
      task_id: taskMatch ? taskMatch[1] : undefined,
      campaign_id: qCampaign && uuidRe.test(qCampaign) ? qCampaign : undefined,
      deliverable_id: qDeliverable && uuidRe.test(qDeliverable) ? qDeliverable : undefined,
    };
  };

  if (!token || !effectiveAgencyId || user?.is_client) {
    return null;
  }

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || loading) return;

    const userMsg: ChatEntry = {
      id: `${Date.now()}-u`,
      role: "user",
      content: text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);

    try {
      const entityCtx = extractEntityContext();
      const res = await copilotApi.chat(
        effectiveAgencyId,
        {
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          thread_id: threadId,
          current_path: pathname,
          ...entityCtx,
        },
        token
      );
      if (res.thread_id) setThreadId(res.thread_id);
      if (res.active_subject !== undefined) setActiveSubject(res.active_subject || null);
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-a`,
          role: "assistant",
          content: res.reply,
          links: res.links || [],
          pending_actions: res.pending_actions || [],
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-e`,
          role: "assistant",
          content: err?.message || "Sorry, I couldn't reach Breiva Copilot right now. Please try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const getFieldVal = (act: CopilotPendingAction, name: string, fallback: unknown) => {
    const existing = formValues[act.id]?.[name];
    if (existing !== undefined) return existing;
    if (fallback !== undefined && fallback !== null) return String(fallback);
    const fromPayload = act.payload?.[name];
    return fromPayload !== undefined && fromPayload !== null ? String(fromPayload) : "";
  };

  const setFieldVal = (actId: string, name: string, value: string) => {
    setFormValues((prev) => ({
      ...prev,
      [actId]: {
        ...(prev[actId] || {}),
        [name]: value,
      },
    }));
  };

  const confirmAction = async (act: CopilotPendingAction) => {
    const mergedPayload: Record<string, unknown> = { ...(act.payload || {}) };
    if (act.fields && act.fields.length > 0) {
      for (const f of act.fields) {
        const val = getFieldVal(act, f.name, f.value).trim();
        if (f.required && !val) {
          setActionStatus((prev) => ({
            ...prev,
            [act.id]: { state: "error", text: `Please fill in "${f.label}".` },
          }));
          return;
        }
        if (val !== "") {
          mergedPayload[f.name] = f.type === "number" ? Number(val) : val;
        }
      }
    }
    setExecutingId(act.id);
    setActionStatus((prev) => {
      const next = { ...prev };
      if (next[act.id]?.state === "error") delete next[act.id];
      return next;
    });
    try {
      const res = await copilotApi.execute(
        effectiveAgencyId,
        { action_type: act.action_type, payload: mergedPayload },
        token
      );
      setActionStatus((prev) => ({
        ...prev,
        [act.id]: {
          state: "done",
          text: res.message,
          href: res.navigate_to || undefined,
        },
      }));
      window.dispatchEvent(new CustomEvent("agencyos:badge-refresh"));
      window.dispatchEvent(
        new CustomEvent("agencyos:copilot-executed", {
          detail: { action_type: act.action_type, navigate_to: res.navigate_to },
        })
      );
      router.refresh();
    } catch (err: any) {
      setActionStatus((prev) => ({
        ...prev,
        [act.id]: {
          state: "error",
          text: err?.message || "Action failed.",
        },
      }));
    } finally {
      setExecutingId(null);
    }
  };

  const cancelAction = (act: CopilotPendingAction) => {
    setActionStatus((prev) => ({
      ...prev,
      [act.id]: { state: "cancelled", text: "Cancelled — nothing was changed." },
    }));
  };

  const starters = getStarterPrompts(pathname);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Open Breiva Copilot (⌘J)"
        title="Ask Breiva Copilot to do work for you (⌘J)"
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#191919] hover:bg-[#2F2E2B] text-white dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] dark:text-[#101014] text-xs font-bold shadow-[0_8px_28px_rgba(0,0,0,0.28)] dark:shadow-[0_8px_28px_rgba(167,139,250,0.4)] ring-2 ring-[#A78BFA]/40 dark:ring-white/20 transition-[transform,box-shadow,background-color] duration-150 hover:-translate-y-0.5 active:scale-[0.97] cursor-pointer print:hidden"
      >
        <span className="relative flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-[#A78BFA] dark:text-[#101014]" />
          <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#191919] dark:ring-[#A78BFA]" />
        </span>
        <span className="hidden sm:inline">Ask Copilot</span>
        <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold bg-white text-[#111114] border border-black/15 dark:bg-[#101014] dark:text-[#F2F0F7] dark:border-white/20">⌘J</kbd>
      </button>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50"
        onClick={() => setIsOpen(false)}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="Breiva Copilot"
        className="fixed inset-y-0 right-0 z-50 w-full max-w-[420px] bg-white dark:bg-[#17171E] border-l border-black/[0.08] dark:border-white/[0.08] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="h-14 px-4 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#191919] dark:bg-[#A78BFA]/20 text-white dark:text-[#A78BFA] flex items-center justify-center">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div>
              <h2 className="text-sm font-heading font-semibold text-[#191919] dark:text-[#F2F0F7] leading-tight">
                Breiva Copilot
              </h2>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] leading-tight">
                Asks permission before every change
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  setMessages([]);
                  setActionStatus({});
                  setThreadId(null);
                  setActiveSubject(null);
                  try {
                    await copilotApi.resetThread(effectiveAgencyId, token);
                  } catch {
                    // Local clear still succeeded
                  }
                }}
                aria-label="Reset conversation"
                title="New conversation"
                className="p-1.5 rounded-lg text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close Copilot"
              className="p-1.5 rounded-lg text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Active Context Pill */}
        {(() => {
          const isTaskPage = /^\/tasks\/[0-9a-f-]{36}/i.test(pathname);
          const isClientPage = /^\/clients\/[0-9a-f-]{36}/i.test(pathname);
          const pillType = activeSubject?.entity_type || (isTaskPage ? "task" : isClientPage ? "client" : null);
          const pillLabel = activeSubject?.label || (isTaskPage ? "Current task on screen" : isClientPage ? "Current client on screen" : null);
          if (!pillType || !pillLabel) return null;
          return (
            <div className="px-4 py-1.5 border-b border-black/[0.06] dark:border-white/[0.06] bg-[#F7F6F3] dark:bg-[#101014]/60 flex items-center gap-1.5 text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] shrink-0">
              <span className="uppercase tracking-wider text-[10px] font-semibold text-[#2383E2] dark:text-[#A78BFA]">
                Focus ({pillType}):
              </span>
              <span className="truncate font-medium text-[#191919] dark:text-[#F2F0F7]">
                {pillLabel}
              </span>
            </div>
          );
        })()}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-6">
              <div className="text-center space-y-1.5">
                <p className="text-sm font-heading font-semibold text-[#191919] dark:text-[#F2F0F7]">
                  Tell me what you want to get done
                </p>
                <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] max-w-xs mx-auto leading-relaxed">
                  I can inspect your workspace, find overdue work, navigate anywhere, and queue edits for your 1-click approval.
                </p>
              </div>
              <div className="space-y-2 pt-2">
                {starters.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] hover:border-[#2383E2] dark:hover:border-[#A78BFA]/50 text-xs font-medium text-[#191919] dark:text-[#F2F0F7] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{prompt}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#6B6A65] dark:text-[#A3A0B0] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "flex justify-end" : "space-y-2.5"}>
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2 text-xs bg-[#191919] text-white dark:bg-[#A78BFA] dark:text-[#101014] leading-relaxed"
                      : "rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs bg-[#F7F6F3] dark:bg-[#101014] text-[#191919] dark:text-[#F2F0F7] border border-black/[0.06] dark:border-white/[0.06] leading-relaxed"
                  }
                >
                  {m.role === "assistant" ? (
                    <MarkdownRenderer content={m.content} preserveMarkdown />
                  ) : (
                    m.content
                  )}
                </div>

                {/* Clickable Navigation Links */}
                {m.links && m.links.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {m.links.map((lnk, idx) => (
                      <Link
                        key={idx}
                        href={lnk.href}
                        onClick={() => setIsOpen(false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#EFEFED] dark:bg-[#20202A] text-[#2383E2] dark:text-[#A78BFA] border border-black/[0.08] dark:border-white/[0.08] hover:underline"
                      >
                        <span>{lnk.label}</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    ))}
                  </div>
                )}

                {/* Permission Confirmation Cards */}
                {m.pending_actions && m.pending_actions.length > 0 && (
                  <div className="space-y-2">
                    {m.pending_actions.map((act) => {
                      const st = actionStatus[act.id];
                      const isHighRisk = act.tier === "tier2";
                      return (
                        <div
                          key={act.id}
                          className={`rounded-xl p-3 border text-xs space-y-2 ${
                            isHighRisk
                              ? "bg-rose-500/5 border-rose-500/35"
                              : "bg-white dark:bg-[#101014] border-black/[0.1] dark:border-white/[0.12]"
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {isHighRisk ? (
                              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-[#2383E2] dark:text-[#A78BFA] shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-[#191919] dark:text-[#F2F0F7]">
                                {act.title}
                              </p>
                              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5 leading-snug">
                                {act.summary}
                              </p>
                            </div>
                          </div>

                          {/* Interactive Editable Form Fields */}
                          {(!st || st.state === "error") && act.fields && act.fields.length > 0 && (
                            <div className="space-y-2 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.06]">
                              {act.fields.map((f) => {
                                const val = getFieldVal(act, f.name, f.value);
                                const inputCls =
                                  "w-full rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-[#F7F6F3] dark:bg-[#17171E] px-2.5 py-1.5 text-[11px] text-[#191919] dark:text-[#F2F0F7] placeholder:text-[#6B6A65]/60 dark:placeholder:text-[#A3A0B0]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40";
                                return (
                                  <label key={f.name} className="block space-y-1">
                                    <span className="text-[11px] font-medium text-[#6B6A65] dark:text-[#A3A0B0]">
                                      {f.label}
                                      {f.required && <span className="text-rose-500 ml-0.5">*</span>}
                                    </span>
                                    {f.type === "textarea" ? (
                                      <textarea
                                        rows={2}
                                        value={val}
                                        placeholder={f.placeholder || ""}
                                        onChange={(e) => setFieldVal(act.id, f.name, e.target.value)}
                                        className={`${inputCls} resize-y`}
                                      />
                                    ) : f.type === "select" ? (
                                      <select
                                        value={val}
                                        onChange={(e) => setFieldVal(act.id, f.name, e.target.value)}
                                        className={inputCls}
                                      >
                                        <option value="">Select...</option>
                                        {(f.options || []).map((opt) => (
                                          <option key={opt} value={opt}>
                                            {opt.replace(/_/g, " ")}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input
                                        type={f.type}
                                        value={val}
                                        placeholder={f.placeholder || ""}
                                        onChange={(e) => setFieldVal(act.id, f.name, e.target.value)}
                                        className={inputCls}
                                      />
                                    )}
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {st?.state === "error" && (
                            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                              {st.text}
                            </p>
                          )}

                          {!st || st.state === "error" ? (
                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                disabled={executingId === act.id}
                                onClick={() => cancelAction(act)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={executingId === act.id}
                                onClick={() => confirmAction(act)}
                                className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 ${
                                  isHighRisk
                                    ? "bg-rose-600 hover:bg-rose-700 text-white"
                                    : "bg-[#191919] hover:bg-[#2F2E2B] text-white dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] dark:text-[#101014]"
                                }`}
                              >
                                {executingId === act.id && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>
                                  {isHighRisk
                                    ? "Confirm Delete"
                                    : act.fields && act.fields.length > 0
                                    ? "Submit & Confirm"
                                    : "Confirm"}
                                </span>
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/[0.06] dark:border-white/[0.06] text-[11px]">
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  st.state === "done"
                                    ? "text-emerald-700 dark:text-[#45B88A]"
                                    : "text-[#6B6A65] dark:text-[#A3A0B0]"
                                }`}
                              >
                                {st.state === "done" && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                                <span>{st.text}</span>
                              </span>
                              {st.href && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    router.push(st.href!);
                                    setIsOpen(false);
                                  }}
                                  className="text-[#2383E2] dark:text-[#A78BFA] font-semibold hover:underline cursor-pointer shrink-0"
                                >
                                  Open →
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#6B6A65] dark:text-[#A3A0B0] px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2383E2] dark:text-[#A78BFA]" />
              <span>Checking your workspace...</span>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-3 border-t border-black/[0.08] dark:border-white/[0.08] bg-[#F7F6F3] dark:bg-[#101014]/60 shrink-0"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Ask or tell Breiva what to do... (⌘J)"
              className="flex-1 bg-white dark:bg-[#101014] border border-black/[0.1] dark:border-white/[0.1] rounded-xl px-3 py-2 text-xs text-[#191919] dark:text-[#F2F0F7] placeholder:text-[#6B6A65]/70 dark:placeholder:text-[#A3A0B0]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 resize-none max-h-28"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Send message to Copilot"
              className="w-9 h-9 rounded-xl bg-[#191919] hover:bg-[#2F2E2B] dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] text-white dark:text-[#101014] flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}
