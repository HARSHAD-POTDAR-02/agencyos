"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { MessagesSquare, Send, Trash2, Loader2, Sparkles, Building2, Layers, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { clientApi, campaignApi } from "@/lib/api";
import { useLiveRefresh } from "@/lib/use-live-refresh";
import type { DiscussionMessage } from "@/components/campaign-studio/CampaignDiscussionPanel";

interface ClientItem {
  id: string;
  business_name: string;
}

interface CampaignItem {
  id: string;
  title?: string;
  name?: string;
  period_month?: number;
  period_year?: number;
}

export default function DiscussionPage() {
  const { token, activeAgencyId, agencies } = useAuth();
  const effectiveAgencyId = activeAgencyId || agencies[0]?.agency_id || "";

  const [clients, setClients] = useState<ClientItem[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");

  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showNewCampaign, setShowNewCampaign] = useState(false);
  const [newCampaignTitle, setNewCampaignTitle] = useState("");
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  // Load clients
  useEffect(() => {
    if (!effectiveAgencyId || !token) return;
    clientApi
      .list(effectiveAgencyId, token)
      .then((res: unknown) => {
        const list = Array.isArray(res) ? (res as ClientItem[]) : [];
        setClients(list);
        if (list.length > 0 && !selectedClientId) {
          setSelectedClientId(list[0].id);
        }
      })
      .catch((err) => console.error("Failed to load clients:", err));
  }, [effectiveAgencyId, token, selectedClientId]);

  // Load campaigns for selected client
  useEffect(() => {
    if (!effectiveAgencyId || !selectedClientId || !token) {
      setCampaigns([]);
      setSelectedCampaignId("");
      return;
    }
    campaignApi
      .list(effectiveAgencyId, selectedClientId, token)
      .then((res: unknown) => {
        const list = Array.isArray(res) ? (res as CampaignItem[]) : [];
        setCampaigns(list);
        setSelectedCampaignId(list.length > 0 ? list[0].id : "");
      })
      .catch((err) => console.error("Failed to load campaigns:", err));
  }, [effectiveAgencyId, selectedClientId, token]);

  const fetchMessages = useCallback(
    async (silent = false) => {
      if (!effectiveAgencyId || !selectedCampaignId || !token) {
        setMessages([]);
        return;
      }
      if (!silent) setLoadingMessages(true);
      try {
        const data = await campaignApi.listDiscussion(effectiveAgencyId, selectedCampaignId, token);
        setMessages(Array.isArray(data) ? data : []);
        setError(null);
      } catch (err: unknown) {
        if (!silent) {
          setError(err instanceof Error ? err.message : "Failed to load discussion");
        }
      } finally {
        if (!silent) setLoadingMessages(false);
      }
    },
    [effectiveAgencyId, selectedCampaignId, token]
  );

  useEffect(() => {
    void fetchMessages(false);
  }, [fetchMessages]);

  useLiveRefresh(
    () => fetchMessages(true),
    10000,
    Boolean(effectiveAgencyId && selectedCampaignId && token)
  );

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || sending || !effectiveAgencyId || !selectedCampaignId || !token) return;
    setSending(true);
    setError(null);
    try {
      const created = await campaignApi.postDiscussion(
        effectiveAgencyId,
        selectedCampaignId,
        draft.trim(),
        token
      );
      setMessages((prev) => [...prev, created]);
      setDraft("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to post message");
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    if (!effectiveAgencyId || !selectedCampaignId || !token) return;
    try {
      await campaignApi.deleteDiscussion(effectiveAgencyId, selectedCampaignId, messageId, token);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete message");
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCampaignTitle.trim() || !effectiveAgencyId || !selectedClientId || !token || creatingCampaign) return;
    setCreatingCampaign(true);
    setError(null);
    try {
      const now = new Date();
      const created = (await campaignApi.create(
        effectiveAgencyId,
        selectedClientId,
        {
          name: newCampaignTitle.trim(),
          period_month: now.getMonth() + 1,
          period_year: now.getFullYear(),
        },
        token
      )) as CampaignItem;
      setCampaigns((prev) => [created, ...prev]);
      setSelectedCampaignId(created.id);
      setNewCampaignTitle("");
      setShowNewCampaign(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create campaign");
    } finally {
      setCreatingCampaign(false);
    }
  };

  return (
    <div className="h-[calc(100vh-3.5rem)] flex flex-col bg-[#FBFBFA] dark:bg-[#101014] text-[#191919] dark:text-[#F2F0F7]">
      {/* Top Bar */}
      <div className="px-6 py-4 border-b border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#14141A] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#2383E2]/10 dark:bg-[#A78BFA]/15 flex items-center justify-center text-[#2383E2] dark:text-[#A78BFA]">
            <MessagesSquare className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base font-heading font-bold tracking-tight">Discussion</h1>
            <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
              Team campaign notes automatically read by AI agents during strategy &amp; content generation.
            </p>
          </div>
        </div>

        {/* Client & Campaign Selectors */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#1C1C24]">
            <Building2 className="w-3.5 h-3.5 text-[#6B6A65] dark:text-[#A3A0B0]" />
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="bg-transparent text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 cursor-pointer"
              aria-label="Select Client"
            >
              {clients.length === 0 ? (
                <option value="">No clients</option>
              ) : (
                clients.map((c) => (
                  <option key={c.id} value={c.id} className="bg-white dark:bg-[#1C1C24]">
                    {c.business_name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#1C1C24]">
            <Layers className="w-3.5 h-3.5 text-[#6B6A65] dark:text-[#A3A0B0]" />
            <select
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="bg-transparent text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 cursor-pointer max-w-[240px]"
              aria-label="Select Campaign"
            >
              {campaigns.length === 0 ? (
                <option value="">No campaigns for client</option>
              ) : (
                campaigns.map((cp) => (
                  <option key={cp.id} value={cp.id} className="bg-white dark:bg-[#1C1C24]">
                    {cp.title || cp.name || "Untitled Campaign"}
                  </option>
                ))
              )}
            </select>
          </div>

          <button
            type="button"
            disabled={!selectedClientId}
            onClick={() => setShowNewCampaign((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EFEFED] hover:bg-[#E5E5E2] dark:bg-[#20202A] dark:hover:bg-[#282836] text-[#191919] dark:text-[#F2F0F7] border border-black/[0.08] dark:border-white/[0.08] text-xs font-medium disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Campaign</span>
          </button>
        </div>
      </div>

      {showNewCampaign && (
        <form
          onSubmit={handleCreateCampaign}
          className="px-6 py-3 bg-[#F7F6F3] dark:bg-[#17171E] border-b border-black/[0.08] dark:border-white/[0.08] flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            value={newCampaignTitle}
            onChange={(e) => setNewCampaignTitle(e.target.value)}
            placeholder="Campaign name (e.g. Diwali Gifting Launch)..."
            className="flex-1 min-w-[220px] rounded-xl border border-black/[0.1] dark:border-white/[0.1] bg-white dark:bg-[#1C1C24] px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#2383E2]/40 dark:focus:ring-[#A78BFA]/40"
            autoFocus
          />
          <button
            type="submit"
            disabled={!newCampaignTitle.trim() || creatingCampaign}
            className="px-3.5 py-1.5 rounded-xl bg-[#191919] dark:bg-[#A78BFA] text-white dark:text-[#101014] text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {creatingCampaign ? "Creating..." : "Create"}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNewCampaign(false);
              setNewCampaignTitle("");
            }}
            className="px-3 py-1.5 rounded-xl text-xs text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Agent Context Banner */}
      <div className="px-6 py-2 bg-[#F7F6F3] dark:bg-white/[0.03] border-b border-black/[0.06] dark:border-white/[0.06] flex items-center gap-2 text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
        <Sparkles className="w-3.5 h-3.5 text-[#2383E2] dark:text-[#A78BFA] shrink-0" />
        <span>
          Anything posted here is shared with your team and injected into Campaign Strategist &amp; Content Architect.
        </span>
      </div>

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-3 max-w-4xl w-full mx-auto">
        {!selectedCampaignId ? (
          <div className="py-16 text-center text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
            Select a client and campaign above to start a discussion.
          </div>
        ) : loadingMessages && messages.length === 0 ? (
          <div className="py-16 flex items-center justify-center text-xs text-[#6B6A65] dark:text-[#A3A0B0] gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading discussion...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="py-16 text-center space-y-1.5">
            <p className="text-sm font-medium">No discussion messages yet</p>
            <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
              Post campaign angles, client feedback, or creative constraints below.
            </p>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className="p-4 rounded-2xl bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-white/[0.08] space-y-1.5 shadow-2xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold">{m.author_name}</span>
                  <span className="text-[11px] font-mono uppercase px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0]">
                    {m.author_role}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#8C8A84]">
                    {new Date(m.created_at).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    className="p-1 rounded text-[#8C8A84] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    title="Delete message"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-[#37352F] dark:text-[#D4D2DF] whitespace-pre-wrap leading-relaxed">
                {m.content}
              </p>
            </div>
          ))
        )}
        <div ref={listEndRef} />
      </div>

      {error && (
        <div className="max-w-4xl w-full mx-auto px-6 pb-2">
          <div className="px-3.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400">
            {error}
          </div>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="border-t border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#14141A] px-6 py-4"
      >
        <div className="max-w-4xl mx-auto flex items-end gap-3">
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
            disabled={!selectedCampaignId}
            placeholder={
              selectedCampaignId
                ? "Message your team & AI agents about this campaign..."
                : "Select a campaign first..."
            }
            className="flex-1 resize-none rounded-xl border border-black/[0.1] dark:border-white/[0.1] bg-[#FBFBFA] dark:bg-[#1C1C24] px-3.5 py-2.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#2383E2]/40 dark:focus:ring-[#A78BFA]/40 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!selectedCampaignId || !draft.trim() || sending}
            className="px-4 py-2.5 rounded-xl bg-[#191919] hover:bg-[#2F2E2B] dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] text-white dark:text-[#101014] text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>Send</span>
          </button>
        </div>
      </form>
    </div>
  );
}
