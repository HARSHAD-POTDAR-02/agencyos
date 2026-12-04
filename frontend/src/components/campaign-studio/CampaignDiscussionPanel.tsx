"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { MessagesSquare, Send, Trash2, X, Loader2, Sparkles } from "lucide-react";
import { campaignApi } from "@/lib/api";
import { useLiveRefresh } from "@/lib/use-live-refresh";

export interface DiscussionMessage {
  id: string;
  agency_id: string;
  campaign_id: string;
  author_user_id?: string | null;
  author_name: string;
  author_role: string;
  content: string;
  created_at: string;
}

interface CampaignDiscussionPanelProps {
  isOpen: boolean;
  onClose: () => void;
  agencyId: string;
  campaignId: string;
  token: string;
  currentUserId?: string;
  currentUserRole?: string;
}

export function CampaignDiscussionPanel({
  isOpen,
  onClose,
  agencyId,
  campaignId,
  token,
  currentUserId,
  currentUserRole,
}: CampaignDiscussionPanelProps) {
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  const fetchMessages = useCallback(
    async (silent = false) => {
      if (!agencyId || !campaignId || !token) return;
      if (!silent) setLoading(true);
      try {
        const data = await campaignApi.listDiscussion(agencyId, campaignId, token);
        setMessages(Array.isArray(data) ? data : []);
        setError(null);
      } catch (err: unknown) {
        if (!silent) {
          setError(err instanceof Error ? err.message : "Failed to load discussion");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [agencyId, campaignId, token]
  );

  useEffect(() => {
    if (isOpen) {
      void fetchMessages(false);
    }
  }, [isOpen, fetchMessages]);

  useLiveRefresh(() => fetchMessages(true), 10000, isOpen && Boolean(agencyId && campaignId && token));

  useEffect(() => {
    if (isOpen) {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isOpen]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const created = await campaignApi.postDiscussion(agencyId, campaignId, draft.trim(), token);
      setMessages((prev) => [...prev, created]);
      setDraft("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to post message");
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      await campaignApi.deleteDiscussion(agencyId, campaignId, messageId, token);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete message");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div className="w-full max-w-md bg-white dark:bg-[#14141A] border-l border-black/[0.08] dark:border-white/[0.08] h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#2383E2]/10 dark:bg-[#A78BFA]/15 flex items-center justify-center text-[#2383E2] dark:text-[#A78BFA]">
              <MessagesSquare className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7]">
                Discussion
              </h2>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
                {messages.length} {messages.length === 1 ? "note" : "notes"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6B6A65] hover:text-[#191919] hover:bg-black/[0.04] dark:text-[#A3A0B0] dark:hover:text-white dark:hover:bg-white/[0.06] cursor-pointer"
            aria-label="Close Discussion"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Agent Context Notice */}
        <div className="px-5 py-2.5 bg-[#F7F6F3] dark:bg-white/[0.03] border-b border-black/[0.06] dark:border-white/[0.06] flex items-center gap-2 text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
          <Sparkles className="w-3.5 h-3.5 text-[#2383E2] dark:text-[#A78BFA] shrink-0" />
          <span>AI agents automatically read this discussion when generating or revising strategy &amp; content.</span>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading && messages.length === 0 ? (
            <div className="py-12 flex items-center justify-center text-xs text-[#6B6A65] dark:text-[#A3A0B0] gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading discussion...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="py-12 text-center space-y-1.5">
              <p className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7]">
                No discussion notes yet
              </p>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] max-w-xs mx-auto">
                Share campaign angles, client preferences, or constraints here for your team and AI agents.
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const canDelete =
                m.author_user_id === currentUserId ||
                currentUserRole === "owner" ||
                currentUserRole === "manager";
              return (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl bg-[#FBFBFA] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7] truncate">
                        {m.author_name}
                      </span>
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0]">
                        {m.author_role}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-[#8C8A84]">
                        {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(m.id)}
                          className="p-1 rounded text-[#8C8A84] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                          title="Delete note"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[#37352F] dark:text-[#D4D2DF] whitespace-pre-wrap leading-relaxed">
                    {m.content}
                  </p>
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {error && (
          <div className="mx-5 mb-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="p-4 border-t border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#14141A] flex items-end gap-2"
        >
          <textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend(e);
              }
            }}
            placeholder="Add a note for the team & AI agents..."
            className="flex-1 resize-none rounded-xl border border-black/[0.1] dark:border-white/[0.1] bg-[#FBFBFA] dark:bg-[#1C1C24] px-3 py-2 text-xs text-[#191919] dark:text-[#F2F0F7] placeholder:text-[#8C8A84] focus:outline-none focus:ring-2 focus:ring-[#2383E2]/40 dark:focus:ring-[#A78BFA]/40"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            className="px-3.5 py-2.5 rounded-xl bg-[#191919] hover:bg-[#2F2E2B] dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] text-white dark:text-[#101014] text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Post</span>
          </button>
        </form>
      </div>
    </div>
  );
}
