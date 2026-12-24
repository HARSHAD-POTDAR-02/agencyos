"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { clientApi, campaignApi } from "@/lib/api";
import { 
  DeliverableEditorModal, 
  type DeliverableItem, 
  type ReelSceneItem, 
  type CarouselSlideItem 
} from "@/components/campaign-studio/DeliverableEditorModal";
import { StrategyPitchDeckModal } from "@/components/campaign-studio/StrategyPitchDeckModal";
import {
  CalendarDays,
  Sparkles,
  Layers,
  CheckCircle2,
  AlertCircle,
  Clock,
  Filter,
  List,
  Grid,
  ChevronDown,
  ChevronUp,
  Volume2,
  Eye,
  Hash,
  Send,
  Kanban,
  FileText,
  Building2,
  RefreshCw,
  Trash2,
  TrendingUp,
  Video,
  Layers2,
  Check,
  FileCheck,
  Cpu,
  ChevronRight,
  ArrowRight,
  Loader2,
  Copy,
  Presentation,
  Rocket,
  XCircle,
  RotateCcw,
} from "lucide-react";

interface Client {
  id: string;
  business_name: string;
  industry: string | null;
}

interface QualityFindingItem {
  category: string;
  severity: string;
  deliverable_title?: string;
  issue_description: string;
  remediation_instruction: string;
}

interface QualityEvaluationItem {
  is_approved_for_human_review: boolean;
  compliance_score: number;
  brand_compliance_score?: number;
  completeness_score?: number;
  marketing_effectiveness_score?: number;
  hard_gates?: string[];
  soft_signals?: Array<Record<string, any> | string>;
  findings: QualityFindingItem[];
  revision_required: boolean;
}

interface BrandContextSummary {
  business_name?: string;
  industry?: string;
  confirmed_facts_count?: number;
  verified_offers?: string[];
  prohibited_terms?: string[];
  prohibited_claims?: string[];
  conflicts?: string[];
}

interface MarketResearchSummary {
  evidence_count?: number;
  top_topics?: string[];
  competitor_angles?: string[];
}

interface PerformanceSummary {
  deliverables_analyzed?: number;
  fatigue_signals?: Array<{
    platform: string;
    deliverable_type: string;
    dropoff_percentage: number;
    recommended_action: string;
  }>;
  recommended_formats?: string[];
}

interface AiPlanDraft {
  campaign_name: string;
  start_date?: string;
  end_date?: string;
  duration_days?: number;
  objective?: string;
  brand_voice?: string;
  content_pillars?: string[];
  total_deliverables_planned: number;
  generator?: string;
  deliverables: DeliverableItem[];
  strategy?: {
    campaign_theme?: string;
    primary_objective?: string;
    target_audience_definition?: string;
    pacing_and_cadence?: string;
  };
  quality_evaluation?: QualityEvaluationItem;
  brand_context_summary?: BrandContextSummary;
  market_research_summary?: MarketResearchSummary;
  performance_summary?: PerformanceSummary;
  pipeline_agents_executed?: string[];
  workflow_status?: string;
  revision_count?: number;
}

interface Campaign {
  id: string;
  client_id: string;
  name: string;
  period_month: number | null;
  period_year: number | null;
  objective: string | null;
  status: string;
  ai_plan_draft: AiPlanDraft | null;
  created_at: string;
}

function CampaignPlansContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialClientId = searchParams.get("clientId") || "";
  const initialCampaignId = searchParams.get("campaignId") || "";

  const { token, activeAgencyId, agencies } = useAuth();
  const effectiveAgencyId = activeAgencyId || (agencies.length > 0 ? agencies[0].agency_id : null);

  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClientId, setSelectedClientId] = useState(initialClientId);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);

  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [selectedPillarFilter, setSelectedPillarFilter] = useState<string>("all");
  const [expandedDay, setExpandedDay] = useState<string | number | null>("1");
  const [expandedReelDay, setExpandedReelDay] = useState<string | number | null>(null);
  const [expandedCarouselDay, setExpandedCarouselDay] = useState<string | number | null>(null);
  const [editingDeliverable, setEditingDeliverable] = useState<DeliverableItem | null>(null);

  const handleDeliverableUpdated = (updated: DeliverableItem) => {
    if (!selectedCampaign || !selectedCampaign.ai_plan_draft) return;
    const draft = { ...selectedCampaign.ai_plan_draft };
    const delivs = [...(draft.deliverables || [])];
    const idx = delivs.findIndex(
      (d: any) => (d.planned_day || d.day_number) === updated.day_number
    );
    if (idx !== -1) {
      delivs[idx] = { ...delivs[idx], ...updated };
    } else if (updated.day_number <= delivs.length) {
      delivs[updated.day_number - 1] = { ...delivs[updated.day_number - 1], ...updated };
    }
    draft.deliverables = delivs;
    const updatedCampaign = { ...selectedCampaign, ai_plan_draft: draft };
    setSelectedCampaign(updatedCampaign);
    setCampaigns((prev) =>
      prev.map((c) => (c.id === updatedCampaign.id ? updatedCampaign : c))
    );
    setNotification({
      type: "success",
      text: `Updated Day ${updated.day_number} in campaign plan!`,
    });
  };

  const [converting, setConverting] = useState(false);
  const [savingLearnings, setSavingLearnings] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showPitchDeck, setShowPitchDeck] = useState(false);
  const [copiedHookDay, setCopiedHookDay] = useState<number | null>(null);
  const [notification, setNotification] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Load clients
  useEffect(() => {
    if (!token || !effectiveAgencyId) return;
    clientApi
      .list(effectiveAgencyId, token)
      .then((data: any) => {
        const list = data as Client[];
        setClients(list);
        if (!selectedClientId && list.length > 0) {
          setSelectedClientId(list[0].id);
        }
      })
      .catch((err) => console.error("Failed to load clients", err));
  }, [token, effectiveAgencyId, selectedClientId]);

  // Load campaigns for selected client
  const loadCampaigns = useCallback(
    async (clientId: string) => {
      if (!token || !effectiveAgencyId || !clientId) return;
      try {
        const data = (await campaignApi.list(effectiveAgencyId, clientId, token)) as Campaign[];
        setCampaigns(data);

        if (initialCampaignId) {
          const match = data.find((c) => c.id === initialCampaignId);
          if (match) {
            setSelectedCampaign(match);
            return;
          }
        }
        if (data.length > 0) {
          // Auto-select the campaign that has active deliverables in its plan draft, or fallback to first
          const withDraft = data.find(
            (c) => c.ai_plan_draft && (c.ai_plan_draft.deliverables || []).length > 0
          );
          setSelectedCampaign(withDraft || data[0]);
        } else {
          setSelectedCampaign(null);
        }
      } catch (err) {
        console.error("Failed to load campaigns", err);
      }
    },
    [token, effectiveAgencyId, initialCampaignId]
  );

  useEffect(() => {
    if (selectedClientId) {
      loadCampaigns(selectedClientId);
    }
  }, [selectedClientId, loadCampaigns]);

  const [pushingDay, setPushingDay] = useState<number | null>(null);

  // Push a single deliverable to production Kanban
  const handlePushSingleDeliverable = async (deliverable: DeliverableItem) => {
    if (!token || !effectiveAgencyId || !selectedCampaign) return;
    const dayNum = deliverable.day_number;
    setPushingDay(dayNum);
    setNotification(null);

    try {
      const res: any = await campaignApi.convertToTasks(
        effectiveAgencyId,
        selectedCampaign.id,
        token,
        [dayNum]
      );
      setNotification({
        type: "success",
        text: `Day ${dayNum} pushed to production! Created ${res.tasks_created} tasks on Kanban board.`,
      });

      // Update local state immediately
      if (selectedCampaign.ai_plan_draft) {
        const draft = { ...selectedCampaign.ai_plan_draft };
        const delivs = (draft.deliverables || []).map((d: any) =>
          (d.day_number || d.planned_day) === dayNum
            ? { ...d, is_exported: true, status: "in_production" }
            : d
        );
        draft.deliverables = delivs;
        const updated = { ...selectedCampaign, ai_plan_draft: draft };
        setSelectedCampaign(updated);
        setCampaigns((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      }
      await loadCampaigns(selectedClientId);
    } catch (err: any) {
      setNotification({
        type: "error",
        text: err.message || `Failed to push Day ${dayNum} to production.`,
      });
    } finally {
      setPushingDay(null);
    }
  };

  // Reject or restore an individual idea
  const handleToggleReject = async (deliverable: DeliverableItem) => {
    if (!token || !effectiveAgencyId || !selectedCampaign) return;
    const dayNum = deliverable.day_number;
    const newStatus = deliverable.status === "rejected" ? "draft" : "rejected";

    // Optimistically update local state
    if (selectedCampaign.ai_plan_draft) {
      const draft = { ...selectedCampaign.ai_plan_draft };
      const delivs = (draft.deliverables || []).map((d: any) =>
        (d.day_number || d.planned_day) === dayNum ? { ...d, status: newStatus } : d
      );
      draft.deliverables = delivs;
      const updated = { ...selectedCampaign, ai_plan_draft: draft };
      setSelectedCampaign(updated);
      setCampaigns((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    }

    try {
      await campaignApi.updateDeliverable(
        effectiveAgencyId,
        selectedClientId,
        selectedCampaign.id,
        dayNum,
        { deliverable: { ...deliverable, status: newStatus } },
        token
      );
      setNotification({
        type: "success",
        text:
          newStatus === "rejected"
            ? `Day ${dayNum} rejected. It will be excluded from production push.`
            : `Day ${dayNum} restored to active sprint.`,
      });
    } catch (err: any) {
      setNotification({
        type: "error",
        text: err.message || `Failed to update Day ${dayNum} status.`,
      });
    }
  };

  // Convert AI plan to concrete tasks & deliverables (Batch)
  const handleConvertToTasks = async () => {
    if (!token || !effectiveAgencyId || !selectedCampaign) return;
    setConverting(true);
    setNotification(null);

    try {
      // Find all non-rejected, non-exported days
      const activeDays = (selectedCampaign.ai_plan_draft?.deliverables || [])
        .filter((d: any) => d.status !== "rejected" && !d.is_exported && d.status !== "in_production")
        .map((d: any) => d.day_number || d.planned_day);

      if (activeDays.length === 0) {
        setNotification({
          type: "error",
          text: "No eligible deliverables to convert. All items are either rejected or already in production.",
        });
        return;
      }

      const res: any = await campaignApi.convertToTasks(
        effectiveAgencyId,
        selectedCampaign.id,
        token,
        activeDays
      );
      setNotification({
        type: "success",
        text: `Approved! Created ${res.deliverables_created} deliverables and ${res.tasks_created} production tasks.`,
      });
      // Refresh campaign status
      await loadCampaigns(selectedClientId);
    } catch (err: any) {
      setNotification({
        type: "error",
        text: err.message || "Failed to convert plan to tasks.",
      });
    } finally {
      setConverting(false);
    }
  };

  // Delete campaign with working error handling (no "Failed to fetch")
  const handleDeleteCampaign = async () => {
    if (!token || !effectiveAgencyId || !selectedCampaign) return;
    setDeleting(true);
    setNotification(null);

    try {
      await campaignApi.delete(effectiveAgencyId, selectedCampaign.id, token);
      setShowDeleteConfirm(false);
      setNotification({
        type: "success",
        text: `Campaign "${selectedCampaign.name}" deleted successfully.`,
      });
      // Refresh list
      await loadCampaigns(selectedClientId);
    } catch (err: any) {
      setNotification({
        type: "error",
        text: err.message || "Failed to delete campaign.",
      });
    } finally {
      setDeleting(false);
    }
  };

  const copyToClipboard = (text: string, dayNum: number) => {
    navigator.clipboard.writeText(text);
    setCopiedHookDay(dayNum);
    setTimeout(() => setCopiedHookDay(null), 2000);
  };

  const draft = selectedCampaign?.ai_plan_draft;
  const deliverables = draft?.deliverables || [];
  const pillars = draft?.content_pillars || [];
  const quality = draft?.quality_evaluation;
  const strategy = draft?.strategy;

  const pendingPushCount = deliverables.filter(
    (d: any) => !d.is_exported && d.status !== "in_production" && d.status !== "rejected"
  ).length;
  const inProductionCount = deliverables.filter(
    (d: any) => d.is_exported || d.status === "in_production"
  ).length;
  const rejectedCount = deliverables.filter(
    (d: any) => d.status === "rejected"
  ).length;

  const filteredDeliverables =
    selectedPillarFilter === "all"
      ? deliverables
      : deliverables.filter((d) => (d.pillar || "").toLowerCase() === selectedPillarFilter.toLowerCase());

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 py-4 text-[#191919] dark:text-[#F2F0F7]">
      {/* Notifications */}
      {notification && (
        <div
          className={`flex items-center justify-between p-4 rounded-xl border text-sm transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shadow-xs ${
            notification.type === "success"
              ? "bg-[#45B88A]/10 border-[#45B88A]/30 text-[#45B88A]"
              : "bg-[#E16F7B]/10 border-[#E16F7B]/30 text-[#E16F7B]"
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" />
            )}
            <span className="font-medium text-xs">{notification.text}</span>
          </div>
          <button
            onClick={() => setNotification(null)}
            className="text-xs font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-black/[0.08] dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EFEFED] dark:bg-[#20202A] text-[#A78BFA] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center shadow-xs">
              <CalendarDays className="w-4 h-4 text-[#A78BFA]" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-mono text-[#6B6A65] dark:text-[#A3A0B0]">
                <span>Operations</span>
                <span className="text-white/[0.2]">/</span>
                <span className="text-[#A78BFA] font-medium">Campaign Plans</span>
              </div>
              <h1 className="text-2xl font-heading font-bold tracking-tight text-[#191919] dark:text-[#F2F0F7]">Campaign Plans Archive</h1>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
                Review, calibrate, and push AI campaign sprints into production tasks
              </p>
            </div>
          </div>
        </div>

        {/* Client & Campaign Selectors (Linear Toolstrip) */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Client Select */}
          <div className="flex items-center gap-2 bg-[#F7F6F3] dark:bg-[#101014] px-3 py-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] shadow-xs">
            <Building2 className="w-3.5 h-3.5 text-[#A78BFA]" />
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 cursor-pointer"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id} className="bg-white dark:bg-[#17171E] text-[#191919] dark:text-[#F2F0F7]">
                  {c.business_name}
                </option>
              ))}
            </select>
          </div>

          {/* Campaign Sprint Select */}
          {campaigns.length > 0 && (
            <div className="flex items-center gap-2 bg-[#F7F6F3] dark:bg-[#101014] px-3 py-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] shadow-xs">
              <select
                value={selectedCampaign?.id || ""}
                onChange={(e) => {
                  const match = campaigns.find((c) => c.id === e.target.value);
                  if (match) setSelectedCampaign(match);
                }}
                className="bg-transparent text-xs font-medium text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 cursor-pointer max-w-[280px] md:max-w-[380px] truncate font-sans"
              >
                {campaigns.map((c) => {
                  const delivCount = c.ai_plan_draft?.deliverables?.length || 0;
                  return (
                    <option key={c.id} value={c.id} className="bg-white dark:bg-[#17171E] text-[#191919] dark:text-[#F2F0F7]">
                      {c.name} {delivCount > 0 ? `(${delivCount} days)` : `(${c.status})`}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Studio Link Button */}
          <Link
            href={selectedClientId ? `/campaigns?clientId=${selectedClientId}` : "/campaigns"}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] shadow-xs transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>New Sprint in Studio</span>
          </Link>
        </div>
      </header>

      {/* Main Campaign Plan View */}
      {!selectedCampaign ? (
        <div className="flex flex-col items-center justify-center p-12 text-center border border-dashed border-black/[0.08] dark:border-white/[0.08] rounded-2xl surface-card shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-[#EFEFED] dark:bg-[#20202A] text-[#A78BFA] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center mb-4 shadow-xs">
            <Sparkles className="w-7 h-7 text-[#A78BFA]" />
          </div>
          <h2 className="text-base font-heading font-bold text-[#191919] dark:text-[#F2F0F7]">No Campaign Sprint Found</h2>
          <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-1 max-w-md leading-relaxed">
            There are no campaigns generated for this client yet. Launch Campaign Studio to chat with the AI Co-Director and architect your first 30-day sprint.
          </p>
          <Link
            href={selectedClientId ? `/campaigns?clientId=${selectedClientId}` : "/campaigns"}
            className="mt-5 flex items-center gap-2 px-4 py-2 rounded-xl bg-[#A78BFA] text-[#101014] text-xs font-bold hover:bg-[#B69BFF] transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shadow-xs active:scale-[0.98]"
          >
            <Sparkles className="w-4 h-4" />
            <span>Go to Campaign Studio</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Action & Strategy Header Banner */}
          <div className="p-6 rounded-2xl surface-card border border-black/[0.08] dark:border-white/[0.08] shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-lg font-heading font-bold text-[#191919] dark:text-[#F2F0F7]">{selectedCampaign.name}</h2>
                  <span
                    className={`px-2.5 py-0.5 text-[11px] font-mono font-bold uppercase rounded-md border ${
                      selectedCampaign.status === "in_production"
                        ? "bg-[#45B88A]/10 text-[#45B88A] border-[#45B88A]/30"
                        : "bg-amber-100 text-amber-900 border-amber-300 dark:bg-[#E5AA58]/10 dark:text-[#E5AA58] dark:border-[#E5AA58]/30"
                    }`}
                  >
                    {selectedCampaign.status === "in_production" ? "In Production" : "AI Draft • Pending Approval"}
                  </span>

                  {inProductionCount > 0 && (
                    <span className="px-2.5 py-0.5 text-[11px] font-mono font-bold rounded-md bg-[#45B88A]/10 text-[#45B88A] border border-[#45B88A]/30">
                      ✓ {inProductionCount} in Production
                    </span>
                  )}

                  {rejectedCount > 0 && (
                    <span className="px-2.5 py-0.5 text-[11px] font-mono font-bold rounded-md bg-[#E16F7B]/10 text-[#E16F7B] border border-[#E16F7B]/30">
                      ✕ {rejectedCount} Rejected
                    </span>
                  )}

                  {quality && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 text-[11px] font-mono font-bold rounded-md bg-[#A78BFA]/10 text-[#A78BFA] border border-[#A78BFA]/30">
                        🛡️ {typeof quality.compliance_score === "number" && !isNaN(quality.compliance_score)
                          ? (quality.compliance_score <= 1 ? Math.round(quality.compliance_score * 100) : Math.round(quality.compliance_score))
                          : 95}% Overall Ready
                      </span>
                      {typeof quality.brand_compliance_score === "number" && (
                        <span className="px-2 py-0.5 text-[11px] font-mono rounded-md bg-white/[0.04] text-[#6B6A65] dark:text-[#A3A0B0] border border-black/[0.08] dark:border-white/[0.08]">
                          Brand {Math.round(quality.brand_compliance_score * 100)}%
                        </span>
                      )}
                      {typeof quality.completeness_score === "number" && (
                        <span className="px-2 py-0.5 text-[11px] font-mono rounded-md bg-white/[0.04] text-[#6B6A65] dark:text-[#A3A0B0] border border-black/[0.08] dark:border-white/[0.08]">
                          Complete {Math.round(quality.completeness_score * 100)}%
                        </span>
                      )}
                      {typeof quality.marketing_effectiveness_score === "number" && (
                        <span className="px-2 py-0.5 text-[11px] font-mono rounded-md bg-white/[0.04] text-[#6B6A65] dark:text-[#A3A0B0] border border-black/[0.08] dark:border-white/[0.08]">
                          Impact {Math.round(quality.marketing_effectiveness_score * 100)}%
                        </span>
                      )}
                      {Array.isArray(quality.hard_gates) && quality.hard_gates.length > 0 && (
                        <span className="px-2 py-0.5 text-[11px] font-mono rounded-md bg-[#E16F7B]/10 text-[#E16F7B] border border-[#E16F7B]/30">
                          {quality.hard_gates.length} Gate{quality.hard_gates.length === 1 ? "" : "s"}
                        </span>
                      )}
                      {Array.isArray(quality.soft_signals) && quality.soft_signals.length > 0 && (
                        <span
                          title={quality.soft_signals
                            .map((s) => (typeof s === "string" ? s : s.message || s.signal || JSON.stringify(s)))
                            .join(" | ")}
                          className="px-2 py-0.5 text-[11px] font-mono rounded-md bg-[#E5AA58]/10 text-[#E5AA58] border border-[#E5AA58]/30 cursor-help"
                        >
                          {quality.soft_signals.length} Advisory
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {strategy?.campaign_theme && (
                  <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-1 leading-relaxed">
                    Theme: <span className="text-[#191919] dark:text-[#F2F0F7] font-semibold">&ldquo;{strategy.campaign_theme}&rdquo;</span>
                    {strategy.target_audience_definition && (
                      <span className="font-mono text-[11px]"> • Target: {strategy.target_audience_definition}</span>
                    )}
                  </p>
                )}
                {draft?.start_date && draft?.end_date && (
                  <div className="flex items-center gap-1.5 mt-1.5 text-xs text-[#A78BFA] font-mono font-bold">
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>
                      Sprint Timeline: {draft.start_date} to {draft.end_date} ({draft.duration_days || deliverables.length}-Day Sprint · {deliverables.length} Deliverables)
                    </span>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                {/* Present Strategy Pitch Deck */}
                <button
                  type="button"
                  onClick={() => setShowPitchDeck(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EFEFED] dark:bg-[#20202A] hover:bg-[#282836] text-[#191919] dark:text-[#F2F0F7] border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold shadow-xs transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98] cursor-pointer"
                  title="Present Executive Strategy Pitch Deck (Fullscreen & Print PDF)"
                >
                  <Presentation className="w-3.5 h-3.5 text-[#A78BFA]" />
                  <span>Pitch Deck</span>
                </button>

                {/* Save Post-Campaign Learnings to Cortex */}
                <button
                  type="button"
                  disabled={savingLearnings || (inProductionCount === 0 && selectedCampaign.status === "planning")}
                  onClick={async () => {
                    if (!token || !selectedClientId || !selectedCampaign) return;
                    setSavingLearnings(true);
                    setNotification(null);
                    try {
                      const res = await campaignApi.postCampaignLearnings(
                        selectedClientId,
                        selectedCampaign.id,
                        {},
                        token
                      );
                      const count = res?.saved_facts_count ?? res?.post_campaign_learnings?.length ?? 1;
                      setNotification({
                        type: "success",
                        text: `Extracted ${count} post-campaign learning(s) into Mind Memory (/cortex) review queue!`,
                      });
                    } catch (err: any) {
                      setNotification({
                        type: "error",
                        text: err.message || "Failed to extract post-campaign learnings.",
                      });
                    } finally {
                      setSavingLearnings(false);
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EFEFED] dark:bg-[#20202A] hover:bg-[#282836] text-[#191919] dark:text-[#F2F0F7] border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold shadow-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  title={
                    inProductionCount === 0 && selectedCampaign.status === "planning"
                      ? "Push deliverables to production and publish at least one post before saving learnings"
                      : "Analyze published metrics and save validated learnings into Cortex memory"
                  }
                >
                  {savingLearnings ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                  )}
                  <span>{savingLearnings ? "Saving..." : "Save Learnings"}</span>
                </button>

                {pendingPushCount > 0 ? (
                  <button
                    onClick={handleConvertToTasks}
                    disabled={converting}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#45B88A] hover:bg-[#52c998] text-[#101014] font-bold text-xs shadow-xs transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] disabled:opacity-50 cursor-pointer active:scale-[0.98]"
                  >
                    {converting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Pushing to Production...</span>
                      </>
                    ) : (
                      <>
                        <Rocket className="w-3.5 h-3.5" />
                        <span>Push {pendingPushCount} to Production</span>
                      </>
                    )}
                  </button>
                ) : inProductionCount > 0 ? (
                  <Link
                    href="/tasks"
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#45B88A]/10 text-[#45B88A] border border-[#45B88A]/30 text-xs font-semibold hover:bg-[#45B88A]/20 transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shadow-xs"
                  >
                    <Kanban className="w-3.5 h-3.5" />
                    <span>View in Production Kanban →</span>
                  </Link>
                ) : null}

                {/* Delete Campaign Button */}
                <button
                  onClick={() => setShowDeleteConfirm(true)}
                  disabled={deleting}
                  title="Delete Campaign Sprint"
                  className="p-2 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#F7F6F3] dark:bg-[#101014] hover:bg-[#E16F7B]/10 hover:border-[#E16F7B]/30 text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#E16F7B] transition-colors cursor-pointer shadow-xs"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Strategic Pillars Pills */}
            {pillars.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.08] text-xs">
                <span className="text-[#6B6A65] dark:text-[#A3A0B0] font-medium">Core Content Pillars:</span>
                {pillars.map((pillar, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-0.5 rounded-lg bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] font-mono text-[11px] font-medium text-[#191919] dark:text-[#F2F0F7]"
                  >
                    {pillar}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Delete Confirmation Modal */}
          {showDeleteConfirm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
              <div className="surface-card border border-black/[0.08] dark:border-white/[0.08] rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
                <div className="flex items-center gap-3 text-[#E16F7B]">
                  <AlertCircle className="w-6 h-6" />
                  <h3 className="font-heading font-bold text-base text-[#191919] dark:text-[#F2F0F7]">Delete Campaign Sprint?</h3>
                </div>
                <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] leading-relaxed">
                  Are you sure you want to delete <strong>&ldquo;{selectedCampaign.name}&rdquo;</strong>?
                  This will permanently remove the AI draft, deliverables, and associated pipeline tasks.
                </p>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    disabled={deleting}
                    className="px-3.5 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold hover:bg-[#20202A] text-[#191919] dark:text-[#F2F0F7] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDeleteCampaign}
                    disabled={deleting}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#E16F7B] hover:bg-[#e8818c] disabled:opacity-50 disabled:cursor-not-allowed text-[#101014] text-xs font-bold transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer shadow-xs"
                  >
                    {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    <span>Confirm Delete</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Deliverables Section Controls (Linear Toolstrip) */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2.5">
              <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] flex items-center gap-2">
                <span>Planned Deliverables</span>
                <span className="px-2 py-0.2 rounded-full bg-white/[0.06] text-[11px] font-mono font-bold text-[#A78BFA]">
                  {filteredDeliverables.length}
                </span>
              </h3>

              {/* Pillar Filter */}
              <select
                value={selectedPillarFilter}
                onChange={(e) => setSelectedPillarFilter(e.target.value)}
                className="text-xs font-mono font-medium bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-lg px-2.5 py-1 text-[#191919] dark:text-[#F2F0F7] cursor-pointer shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA]/50"
              >
                <option value="all">All Content Pillars</option>
                {pillars.map((p, i) => (
                  <option key={i} value={p}>
                    Pillar: {p}
                  </option>
                ))}
              </select>
            </div>

            {/* View Switcher (Calendar vs List) */}
            <div className="flex items-center bg-[#F7F6F3] dark:bg-[#101014] rounded-lg p-0.5 border border-black/[0.08] dark:border-white/[0.08]">
              <button
                onClick={() => setViewMode("calendar")}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer ${
                  viewMode === "calendar"
                    ? "bg-white/[0.08] text-[#A78BFA] shadow-xs border border-black/[0.08] dark:border-white/[0.08]"
                    : "text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7]"
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span>30-Day Calendar</span>
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer ${
                  viewMode === "list"
                    ? "bg-white/[0.08] text-[#A78BFA] shadow-xs border border-black/[0.08] dark:border-white/[0.08]"
                    : "text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7]"
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Detailed List</span>
              </button>
            </div>
          </div>

          {/* 30-Day Calendar Grid View */}
          {viewMode === "calendar" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {deliverables.length === 0 && (
                    <div className="col-span-full surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-12 text-center">
                      <p className="text-sm font-heading font-semibold text-[#191919] dark:text-[#F2F0F7] mb-1">No deliverables generated yet</p>
                      <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mb-4 max-w-md mx-auto">
                        This sprint is still in planning. Continue in Campaign Studio to finish generating your content plan.
                      </p>
                      <Link
                        href={`/campaigns?clientId=${selectedClientId || ""}&campaignId=${selectedCampaign.id}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#191919] hover:bg-[#2F2E2B] text-white dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] dark:text-[#101014]"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Continue in Campaign Studio →</span>
                      </Link>
                    </div>
                  )}
              {filteredDeliverables.map((item, idx) => {
                const cardKey = item.slot_index !== undefined ? `${item.day_number}-${item.slot_index}` : `${item.day_number}-${idx}`;
                const isReel = item.deliverable_type.toLowerCase().includes("reel") || item.deliverable_type.toLowerCase().includes("video");
                const isCarousel = item.deliverable_type.toLowerCase().includes("carousel");
                const isExpanded = expandedDay === cardKey || expandedDay === item.day_number;
                const isReelExpanded = expandedReelDay === cardKey || expandedReelDay === item.day_number;
                const isCarouselExpanded = expandedCarouselDay === cardKey || expandedCarouselDay === item.day_number;
                const isInProduction = item.is_exported || item.status === "in_production";
                const isRejected = item.status === "rejected";

                return (
                  <div
                    key={cardKey}
                    className={`flex flex-col justify-between p-3.5 rounded-2xl border transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] text-xs surface-card shadow-xs ${
                      isRejected
                        ? "opacity-60 border-white/[0.04] bg-[#141418]"
                        : isExpanded
                        ? "border-[#A78BFA] ring-1 ring-[#A78BFA]/30"
                        : "border-black/[0.08] dark:border-white/[0.08] hover:border-white/[0.18]"
                    }`}
                  >
                    {/* Card Header */}
                    <div>
                      <div className="flex items-center justify-between gap-1 pb-2 border-b border-black/[0.06] dark:border-white/[0.06]">
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-heading font-bold text-[#191919] dark:text-[#F2F0F7] text-xs">
                              Deliverable {idx + 1}
                            </span>
                            <span className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">
                              · Day {item.planned_day || item.day_number}
                            </span>
                          </div>
                          {item.date_label && (
                            <span className="text-[11px] text-[#A78BFA] font-mono font-semibold truncate">
                              {item.date_label}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingDeliverable(item);
                            }}
                            className="p-1 rounded-md text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#A78BFA] hover:bg-[#A78BFA]/10 cursor-pointer transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
                            title={`Deep Dive & Edit Day ${item.day_number} with Scriptwriter AI`}
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                          </button>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono font-bold uppercase border ${
                              isReel
                                ? "bg-[#A78BFA]/10 text-[#A78BFA] border-[#A78BFA]/30"
                                : isCarousel
                                ? "bg-[#69A9D8]/10 text-[#69A9D8] border-[#69A9D8]/30"
                                : "bg-[#45B88A]/10 text-[#45B88A] border-[#45B88A]/30"
                            }`}
                          >
                            {item.deliverable_type}
                          </span>
                          {isInProduction ? (
                            <span className="px-1.5 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#45B88A]/10 text-[#45B88A] border border-[#45B88A]/30">
                              PROD
                            </span>
                          ) : isRejected ? (
                            <span className="px-1.5 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#E16F7B]/10 text-[#E16F7B] border border-[#E16F7B]/30">
                              REJECTED
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Hero Entity Badge */}
                      {item.hero_entity && (
                        <div className="mt-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30 truncate max-w-full">
                            <span>⭐</span>
                            <span className="truncate">{item.hero_entity}</span>
                          </span>
                        </div>
                      )}

                      {/* Title, Hook & Pillar */}
                      <div className="mt-2 space-y-1">
                        {item.title && (
                          <p className="font-bold text-[#191919] dark:text-[#F2F0F7] text-xs leading-snug line-clamp-1">
                            {item.title}
                          </p>
                        )}
                        <span className="text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] block truncate">
                          🎯 {item.pillar}
                        </span>
                        <p className="font-semibold text-[#191919] dark:text-[#F2F0F7] text-xs leading-snug line-clamp-2">
                          &ldquo;{item.hook}&rdquo;
                        </p>
                      </div>

                      {/* Expandable Details */}
                      {isExpanded && (
                        <div className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2 text-[11px]">
                          <div>
                            <span className="font-medium text-[#6B6A65] dark:text-[#A3A0B0]">Visual Concept:</span>
                            <p className="text-[#191919] dark:text-[#F2F0F7] mt-0.5 leading-normal">{item.visual_concept}</p>
                          </div>
                          <div>
                            <span className="font-medium text-[#6B6A65] dark:text-[#A3A0B0]">Caption:</span>
                            <p className="text-[#191919] dark:text-[#F2F0F7] mt-0.5 leading-normal italic line-clamp-3 bg-[#F7F6F3] dark:bg-[#101014] p-2 rounded-lg border border-white/[0.04]">
                              {item.caption}
                            </p>
                          </div>
                          {item.cta && (
                            <div>
                              <span className="font-medium text-[#6B6A65] dark:text-[#A3A0B0]">Call to Action:</span>
                              <p className="text-[#45B88A] font-medium mt-0.5">{item.cta}</p>
                            </div>
                          )}

                          {/* Deep Dive & Edit with Scriptwriter AI Button */}
                          <button
                            onClick={() => setEditingDeliverable(item)}
                            className="w-full mt-2.5 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl bg-[#A78BFA]/15 hover:bg-[#A78BFA]/25 text-[#A78BFA] border border-[#A78BFA]/30 text-[11px] font-bold cursor-pointer transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shadow-xs"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
                            <span>Deep Dive & Edit with Scriptwriter AI</span>
                          </button>

                          {/* Reel Beats Director Button */}
                          {isReel && item.reel_scenes && item.reel_scenes.length > 0 && (
                            <>
                              <button
                                onClick={() =>
                                  setExpandedReelDay(
                                    isReelExpanded ? null : cardKey
                                  )
                                }
                                className="w-full mt-2 flex items-center justify-center gap-1 py-1 rounded-lg bg-[#A78BFA]/10 hover:bg-[#A78BFA]/20 text-[#A78BFA] text-[11px] font-semibold cursor-pointer border border-[#A78BFA]/20"
                              >
                                <Video className="w-3 h-3" />
                                <span>{isReelExpanded ? "Hide Scene Script" : `View ${item.reel_scenes.length} Scene Beats`}</span>
                              </button>
                              {isReelExpanded && (
                                <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto pr-1">
                                  {item.reel_scenes.map((s, sIdx) => (
                                    <div key={`${cardKey}-s-${s.scene_number}-${sIdx}`} className="p-2 rounded-lg bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06] text-[11px]">
                                      <div className="flex items-center justify-between font-mono text-[#A78BFA] font-bold">
                                        <span>S{s.scene_number}</span>
                                        <span className="text-[#6B6A65] dark:text-[#A3A0B0]">{s.timestamp_range}</span>
                                      </div>
                                      <p className="text-[#191919] dark:text-[#F2F0F7] line-clamp-2 mt-0.5">{s.visual_action}</p>
                                      {s.hero_focus && s.hero_focus.length > 0 && (
                                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                                          ⭐ {s.hero_focus.join(", ")}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          )}

                          {/* Carousel Slides Button */}
                          {isCarousel && item.carousel_slides && item.carousel_slides.length > 0 && (
                            <>
                              <button
                                onClick={() =>
                                  setExpandedCarouselDay(
                                    isCarouselExpanded ? null : cardKey
                                  )
                                }
                                className="w-full mt-2 flex items-center justify-center gap-1 py-1 rounded-lg bg-[#69A9D8]/10 hover:bg-[#69A9D8]/20 text-[#69A9D8] text-[11px] font-semibold cursor-pointer border border-[#69A9D8]/20"
                              >
                                <Layers2 className="w-3 h-3" />
                                <span>{isCarouselExpanded ? "Hide Slides" : `View ${item.carousel_slides.length} Slide Deck`}</span>
                              </button>
                              {isCarouselExpanded && (
                                <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto pr-1">
                                  {item.carousel_slides.map((cs, csIdx) => (
                                    <div key={`${cardKey}-cs-${cs.slide_number}-${csIdx}`} className="p-2 rounded-lg bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06] text-[11px]">
                                      <div className="flex items-center justify-between font-mono text-[#69A9D8] font-bold">
                                        <span>Slide {cs.slide_number} ({cs.slide_type})</span>
                                      </div>
                                      <p className="text-[#191919] dark:text-[#F2F0F7] font-semibold mt-0.5">{cs.headline}</p>
                                      <p className="text-[#6B6A65] dark:text-[#A3A0B0] line-clamp-2 mt-0.5">{cs.body_copy}</p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Card Footer Actions & Controls */}
                    <div className="mt-3 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-1.5 flex-wrap">
                      {/* Left: Rejection & Single Push Controls */}
                      {isInProduction ? (
                        <span className="text-[11px] text-[#45B88A] font-mono font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-[#45B88A]" />
                          <span>In Production</span>
                        </span>
                      ) : isRejected ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleReject(item);
                          }}
                          className="text-[11px] font-semibold text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] bg-white/[0.05] hover:bg-white/[0.1] px-2 py-0.5 rounded-md border border-black/[0.08] dark:border-white/[0.08] transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer flex items-center gap-1"
                          title="Restore this deliverable into active sprint"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Restore</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleReject(item);
                            }}
                            className="text-[11px] font-semibold text-[#E16F7B] hover:bg-[#E16F7B]/20 bg-[#E16F7B]/10 px-2 py-0.5 rounded-md border border-[#E16F7B]/20 transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer flex items-center gap-1"
                            title="Reject this idea and exclude from production"
                          >
                            <XCircle className="w-2.5 h-2.5" />
                            <span>Reject</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePushSingleDeliverable(item);
                            }}
                            disabled={pushingDay === item.day_number}
                            className="text-[11px] font-bold text-[#101014] bg-[#A78BFA] hover:bg-[#B69BFF] px-2 py-0.5 rounded-md transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer flex items-center gap-1 shadow-xs disabled:opacity-50"
                            title="Send this single deliverable to production Kanban"
                          >
                            {pushingDay === item.day_number ? (
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            ) : (
                              <Rocket className="w-2.5 h-2.5" />
                            )}
                            <span>Push</span>
                          </button>
                        </div>
                      )}

                      {/* Right: Copy & Expand */}
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => copyToClipboard(item.hook || "", item.day_number)}
                          className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] flex items-center gap-1 cursor-pointer font-mono"
                          title="Copy Hook Text"
                        >
                          {copiedHookDay === item.day_number ? (
                            <Check className="w-3 h-3 text-[#45B88A]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedHookDay === item.day_number ? "Copied" : "Hook"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setExpandedDay(isExpanded ? null : cardKey)}
                          className="text-[11px] font-medium text-[#A78BFA] hover:underline cursor-pointer flex items-center gap-0.5"
                        >
                          <span>{isExpanded ? "Less" : "More"}</span>
                          {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Detailed List View */
            <div className="space-y-4">
                  {deliverables.length === 0 && (
                    <div className="col-span-full surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-12 text-center">
                      <p className="text-sm font-heading font-semibold text-[#191919] dark:text-[#F2F0F7] mb-1">No deliverables generated yet</p>
                      <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mb-4 max-w-md mx-auto">
                        This sprint is still in planning. Continue in Campaign Studio to finish generating your content plan.
                      </p>
                      <Link
                        href={`/campaigns?clientId=${selectedClientId || ""}&campaignId=${selectedCampaign.id}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#191919] hover:bg-[#2F2E2B] text-white dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] dark:text-[#101014]"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Continue in Campaign Studio →</span>
                      </Link>
                    </div>
                  )}
              {filteredDeliverables.map((item, idx) => {
                const listCardKey = item.slot_index !== undefined ? `${item.day_number}-${item.slot_index}` : `${item.day_number}-${idx}`;
                const isReel = item.deliverable_type.toLowerCase().includes("reel") || item.deliverable_type.toLowerCase().includes("video");
                const isCarousel = item.deliverable_type.toLowerCase().includes("carousel");
                const isInProduction = item.is_exported || item.status === "in_production";
                const isRejected = item.status === "rejected";

                return (
                  <div
                    key={listCardKey}
                    className={`p-5 rounded-2xl border surface-card shadow-xs space-y-4 text-xs transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      isRejected ? "opacity-60 border-white/[0.04] bg-[#141418]" : "border-black/[0.08] dark:border-white/[0.08]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/[0.06] dark:border-white/[0.06]">
                      <div className="flex items-center gap-3">
                        <span className="w-8 h-8 rounded-xl bg-[#A78BFA]/10 text-[#A78BFA] border border-[#A78BFA]/30 font-mono font-bold flex items-center justify-center text-xs shrink-0">
                          D{item.day_number}
                        </span>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-heading font-bold text-sm text-[#191919] dark:text-[#F2F0F7]">
                              {item.title || (item.hook ? `Day ${item.day_number}: ${item.hook.slice(0, 45)}...` : `Day ${item.day_number}`)}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold uppercase bg-[#F7F6F3] dark:bg-[#101014] text-[#6B6A65] dark:text-[#A3A0B0] border border-black/[0.08] dark:border-white/[0.08]">
                              {item.platform} • {item.deliverable_type}
                            </span>
                            {isInProduction ? (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold uppercase bg-[#45B88A]/10 text-[#45B88A] border border-[#45B88A]/30">
                                In Production
                              </span>
                            ) : isRejected ? (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold uppercase bg-[#E16F7B]/10 text-[#E16F7B] border border-[#E16F7B]/30">
                                Rejected
                              </span>
                            ) : null}
                            {item.hero_entity && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30">
                                <span>⭐ Hero:</span>
                                <span>{item.hero_entity}</span>
                              </span>
                            )}
                            {(item as any).artifact_status === "stale" && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40">
                                Stale • Blueprint Updated
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5 font-mono">
                            {item.date_label && (
                              <span className="font-semibold text-[#A78BFA] flex items-center gap-1">
                                <CalendarDays className="w-3 h-3" />
                                {item.date_label}
                              </span>
                            )}
                            {item.date_label && <span>•</span>}
                            <span>Pillar: {item.pillar}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {isInProduction ? (
                          <Link
                            href="/tasks"
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#45B88A]/10 text-[#45B88A] border border-[#45B88A]/30 text-xs font-semibold hover:bg-[#45B88A]/20 transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shadow-xs"
                          >
                            <Kanban className="w-3.5 h-3.5" />
                            <span>In Production</span>
                          </Link>
                        ) : isRejected ? (
                          <button
                            type="button"
                            onClick={() => handleToggleReject(item)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restore Idea</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleReject(item)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E16F7B]/10 hover:bg-[#E16F7B]/20 text-[#E16F7B] border border-[#E16F7B]/30 text-xs font-semibold transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer"
                              title="Reject idea and exclude from production"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handlePushSingleDeliverable(item)}
                              disabled={pushingDay === item.day_number}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] text-xs font-bold transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shadow-xs cursor-pointer disabled:opacity-50"
                              title="Push this deliverable directly to production tasks"
                            >
                              {pushingDay === item.day_number ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Rocket className="w-3.5 h-3.5" />
                              )}
                              <span>Push to Tasks</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => setEditingDeliverable(item)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#A78BFA]/15 hover:bg-[#A78BFA]/25 text-[#A78BFA] border border-[#A78BFA]/30 text-xs font-semibold transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer shadow-xs active:scale-[0.98]"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                          <span>Deep Dive & Edit with AI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(item.hook || "", item.day_number)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#F7F6F3] dark:bg-[#101014] hover:bg-[#20202A] text-[#191919] dark:text-[#F2F0F7] transition-colors cursor-pointer text-xs font-mono shadow-xs"
                        >
                          {copiedHookDay === item.day_number ? (
                            <Check className="w-3.5 h-3.5 text-[#45B88A]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedHookDay === item.day_number ? "Copied" : "Copy Hook"}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div>
                        <span className="font-mono uppercase text-[11px] tracking-wider text-[#6B6A65] dark:text-[#A3A0B0] block mb-1">
                          Hook & Opening Angle
                        </span>
                        <p className="font-semibold text-[#191919] dark:text-[#F2F0F7] text-sm">&ldquo;{item.hook}&rdquo;</p>
                        <p className="text-[#6B6A65] dark:text-[#A3A0B0] mt-2 leading-relaxed">
                          <strong className="text-[#191919] dark:text-[#F2F0F7]">Visual Concept:</strong> {item.visual_concept}
                        </p>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-mono uppercase text-[11px] tracking-wider text-[#6B6A65] dark:text-[#A3A0B0] block">
                            Caption & CTA
                          </span>
                          {(item.caption || (item.hashtags && item.hashtags.length > 0)) && (
                            <button
                              type="button"
                              onClick={() => {
                                const tags = (item.hashtags || [])
                                  .map((h) => (h.startsWith("#") ? h : `#${h}`))
                                  .join(" ");
                                const fullText = [item.caption, tags].filter(Boolean).join("\n\n");
                                navigator.clipboard?.writeText(fullText);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] cursor-pointer"
                            >
                              <Copy className="w-3 h-3" /> Copy Caption
                            </button>
                          )}
                        </div>
                        <p className="text-[#191919] dark:text-[#F2F0F7] leading-relaxed italic whitespace-pre-line bg-[#F7F6F3] dark:bg-[#101014] p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06]">
                          {item.caption || "Caption pending generation."}
                        </p>
                        {item.hashtags && item.hashtags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {item.hashtags.map((tag, tIdx) => (
                              <span
                                key={tIdx}
                                className="px-2 py-0.5 rounded-md bg-[#A78BFA]/10 border border-[#A78BFA]/20 text-[#A78BFA] font-mono text-[11px]"
                              >
                                {tag.startsWith("#") ? tag : `#${tag}`}
                              </span>
                            ))}
                          </div>
                        )}
                        {item.cta && (
                          <p className="mt-2 text-[#45B88A] font-semibold text-xs">
                            Call to Action: {item.cta}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Reel Scene Director Breakdown */}
                    {isReel && item.reel_scenes && item.reel_scenes.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
                        <div className="flex items-center justify-between mb-2.5">
                          <span className="font-mono font-bold text-[#A78BFA] text-xs flex items-center gap-1.5">
                            <Video className="w-4 h-4" />
                            <span>Scene-by-Scene Reel Director Script ({item.reel_scenes.length} Beats)</span>
                          </span>
                          <button
                            onClick={() => setEditingDeliverable(item)}
                            className="flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#A78BFA]/10 hover:bg-[#A78BFA]/20 text-[#A78BFA] font-semibold text-[11px] cursor-pointer transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] border border-[#A78BFA]/20"
                          >
                            <Sparkles className="w-3 h-3 text-[#A78BFA]" />
                            <span>Edit Scenes with AI</span>
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {item.reel_scenes.map((scene) => (
                            <div
                              key={scene.scene_number}
                              className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] text-[11px] space-y-1.5"
                            >
                              <div className="flex items-center justify-between font-bold text-[#191919] dark:text-[#F2F0F7]">
                                <span className="font-mono text-xs">Scene {scene.scene_number}</span>
                                <span className="font-mono text-[#6B6A65] dark:text-[#A3A0B0] text-[11px]">{scene.timestamp_range}</span>
                              </div>
                              <p className="text-[#191919] dark:text-[#F2F0F7]">
                                <strong className="text-[#6B6A65] dark:text-[#A3A0B0]">Visual:</strong> {scene.visual_action}
                              </p>
                              {scene.on_screen_text && (
                                <p className="text-[#69A9D8] font-medium">
                                  <strong>Text Overlay:</strong> &ldquo;{scene.on_screen_text}&rdquo;
                                </p>
                              )}
                              <p className="text-[#6B6A65] dark:text-[#A3A0B0] italic">
                                <strong>Voiceover:</strong> &ldquo;{scene.spoken_audio_or_voiceover}&rdquo;
                              </p>
                              {scene.hero_focus && scene.hero_focus.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-1 border-t border-black/[0.08] dark:border-white/[0.04]">
                                  {scene.hero_focus.map((hf, hfIdx) => (
                                    <span key={hfIdx} className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                                      ⭐ {hf}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Carousel Slides Breakdown */}
                    {isCarousel && item.carousel_slides && item.carousel_slides.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
                        <span className="font-mono font-bold text-[#69A9D8] text-xs flex items-center gap-1.5 mb-2.5">
                          <Layers2 className="w-4 h-4" />
                          <span>Carousel Slide Deck ({item.carousel_slides.length} Slides)</span>
                        </span>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                          {item.carousel_slides.map((slide) => (
                            <div
                              key={slide.slide_number}
                              className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] text-[11px] space-y-1.5"
                            >
                              <div className="flex items-center justify-between font-bold text-[#191919] dark:text-[#F2F0F7]">
                                <span className="font-mono text-xs">Slide {slide.slide_number}</span>
                                <span className="text-[11px] uppercase px-1.5 py-0.5 rounded bg-[#EFEFED] dark:bg-[#20202A] text-[#6B6A65] dark:text-[#A3A0B0] border border-black/[0.08] dark:border-white/[0.08] font-mono font-semibold">
                                  {slide.slide_type}
                                </span>
                              </div>
                              <p className="font-bold text-[#191919] dark:text-[#F2F0F7]">&ldquo;{slide.headline}&rdquo;</p>
                              <p className="text-[#6B6A65] dark:text-[#A3A0B0] leading-normal">{slide.body_copy}</p>
                              <p className="text-[#69A9D8] text-[11px] font-mono">
                                <strong>Layout:</strong> {slide.visual_layout}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Deep-Dive Deliverable & Scene Editor Modal with Scriptwriter AI */}
      <DeliverableEditorModal
        isOpen={Boolean(editingDeliverable)}
        onClose={() => setEditingDeliverable(null)}
        deliverable={editingDeliverable}
        campaignId={selectedCampaign?.id || ""}
        clientId={selectedClientId || selectedCampaign?.client_id || ""}
        agencyId={effectiveAgencyId || ""}
        token={token || ""}
        onDeliverableUpdated={handleDeliverableUpdated}
      />

      {/* Client Pitch Deck & Executive Strategy Presentation Modal */}
      <StrategyPitchDeckModal
        isOpen={showPitchDeck}
        onClose={() => setShowPitchDeck(false)}
        campaign={selectedCampaign as any}
        client={clients.find((c) => c.id === (selectedClientId || selectedCampaign?.client_id)) || null}
        agencyId={effectiveAgencyId}
        token={token}
      />
    </div>
  );
}

export default function CampaignPlansPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      }
    >
      <CampaignPlansContent />
    </Suspense>
  );
}

