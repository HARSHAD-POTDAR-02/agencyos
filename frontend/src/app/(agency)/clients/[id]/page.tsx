"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { 
  clientApi, 
  brandProfileApi, 
  contractApi, 
  campaignApi, 
  reviewerApi, 
  socialApi, 
  publishingApi, 
  SocialAccount, 
  MonthlyReport 
} from "@/lib/api";
import {
  ArrowLeft,
  Building2,
  Sparkles,
  ShieldCheck,
  FileText,
  Calendar,
  Plus,
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
  Save,
  Trash2,
  HelpCircle,
  ExternalLink,
  UserCheck,
  Mail,
  X,
  Eye,
  Share2,
  Key,
  BarChart3,
  TrendingUp,
  Send,
  RefreshCw,
  MapPin,
  Globe,
  Quote,
  Target,
  SlidersHorizontal,
  ChevronRight,
  ShieldAlert,
  CheckCheck,
  Brain
} from "lucide-react";

function InstagramIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

function FacebookIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

interface Client {
  id: string;
  agency_id: string;
  business_name: string;
  industry: string | null;
  website: string | null;
  location: string | null;
  contact_person: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  status: "active" | "onboarding" | "paused" | "offboarded";
}

interface BrandProfile {
  id?: string;
  brand_voice: string | null;
  tone_examples: string[] | string | null;
  approved_phrases: string[] | string | null;
  prohibited_claims: string[] | string | null;
  target_audience: string[] | string | null;
  content_pillars: string[] | string | null;
  goals: string[] | { offers?: string[]; products?: string[] } | string | null;
  is_confirmed: boolean;
}

interface ScopeItem {
  id?: string;
  deliverable_type: string;
  platform: string;
  monthly_quantity: number;
}

interface Contract {
  id: string;
  name: string;
  start_date: string;
  end_date: string | null;
  monthly_fee_inr: number | null;
  status: string;
  revision_allowance: number;
  notes: string | null;
  scope_items: ScopeItem[];
}

interface Campaign {
  id: string;
  name: string;
  period_month: number | null;
  period_year: number | null;
  objective: string | null;
  status: string;
  created_at: string;
}

function ClientWorkspaceContent() {
  const params = useParams();
  const router = useRouter();
  const clientId = params.id as string;
  const { token, activeAgencyId, agencies, isSpecialist, isLoading } = useAuth();

  const effectiveAgencyId = activeAgencyId || (agencies.length > 0 ? agencies[0].agency_id : null);

  useEffect(() => {
    if (!isLoading && isSpecialist) {
      router.replace("/tasks");
    }
  }, [isLoading, isSpecialist, router]);

  const [client, setClient] = useState<Client | null>(null);
  const [activeTab, setActiveTab] = useState<"brand" | "contracts" | "campaigns" | "reviewers" | "social" | "reports">("brand");
  const [loading, setLoading] = useState(true);
  const [savingBrand, setSavingBrand] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingClient, setDeletingClient] = useState(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleDeleteClient = async () => {
    if (!token || !effectiveAgencyId || !clientId) return;
    setDeletingClient(true);
    try {
      await clientApi.delete(effectiveAgencyId, clientId, token);
      router.push("/clients");
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to delete client workspace." });
      setDeletingClient(false);
      setShowDeleteModal(false);
    }
  };

  // Social accounts state (Phase 5)
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [socialPlatform, setSocialPlatform] = useState<"instagram" | "facebook">("instagram");
  const [socialAccountName, setSocialAccountName] = useState("");
  const [socialHandle, setSocialHandle] = useState("");
  const [igBusinessId, setIgBusinessId] = useState("");
  const [fbPageId, setFbPageId] = useState("");
  const [socialAccessToken, setSocialAccessToken] = useState("");
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{ username?: string; name?: string } | null>(null);
  const [connectingSocial, setConnectingSocial] = useState(false);
  const [connectingViaMeta, setConnectingViaMeta] = useState(false);

  const handleMetaOAuthRedirect = async () => {
    if (!token || !effectiveAgencyId || !clientId) return;
    setConnectingViaMeta(true);
    try {
      const redirectUri = window.location.origin + "/social/callback";
      const res = await socialApi.getOAuthUrl(effectiveAgencyId, clientId, redirectUri, token);
      if (res.oauth_url) {
        window.open(res.oauth_url, "_blank", "noopener,noreferrer");
        setNotification({
          type: "success",
          text: "Meta sign-in opened in a new tab. Complete authorization there, then return here and refresh.",
        });
      }
      setConnectingViaMeta(false);
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to initialize Meta OAuth login." });
      setConnectingViaMeta(false);
    }
  };

  // Token exchange helper state
  const [showTokenHelper, setShowTokenHelper] = useState(false);
  const [shortToken, setShortToken] = useState("");
  const [exchangingToken, setExchangingToken] = useState(false);

  // Monthly Report state (Phase 5)
  const [monthlyReport, setMonthlyReport] = useState<MonthlyReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportMonth, setReportMonth] = useState(new Date().getMonth() + 1);
  const [reportYear, setReportYear] = useState(new Date().getFullYear());

  // Reviewer state
  const [reviewers, setReviewers] = useState<{ id: string; email: string; full_name: string | null; user_id: string }[]>([]);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteFullName, setInviteFullName] = useState("");
  const [invitePassword, setInvitePassword] = useState("ClientPass123!");
  const [inviting, setInviting] = useState(false);

  // Brand Profile State
  const [brandVoice, setBrandVoice] = useState("");
  const [toneExamplesText, setToneExamplesText] = useState("");
  const [targetAudienceText, setTargetAudienceText] = useState("");
  const [contentPillarsText, setContentPillarsText] = useState("");
  const [prohibitedClaimsText, setProhibitedClaimsText] = useState("");
  const [approvedPhrasesText, setApprovedPhrasesText] = useState("");
  const [verifiedOffersText, setVerifiedOffersText] = useState("");
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [brandExpanded, setBrandExpanded] = useState(false);
  const [lockedSnapshot, setLockedSnapshot] = useState<string | null>(null);
  const currentBrandSnapshot = JSON.stringify({
    brandVoice,
    targetAudienceText,
    prohibitedClaimsText,
    approvedPhrasesText,
  });
  const isBrandLockedClean = isConfirmed && (lockedSnapshot === null || lockedSnapshot === currentBrandSnapshot);
  const [brandJustSaved, setBrandJustSaved] = useState<"draft" | "confirmed" | null>(null);
  const [autoPopulating, setAutoPopulating] = useState(false);
  const [crawlUrlInput, setCrawlUrlInput] = useState("");
  const [lastCrawlInfo, setLastCrawlInfo] = useState<{ pages: number; source: string; urls: string[] } | null>(null);

  // Contracts State
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [showContractModal, setShowContractModal] = useState(false);
  const [editingContractId, setEditingContractId] = useState<string | null>(null);
  const [contractName, setContractName] = useState("Social Media Plan");
  const [monthlyFee, setMonthlyFee] = useState("65000");
  const [startDate, setStartDate] = useState(new Date().toISOString().split("T")[0]);
  const [durationPreset, setDurationPreset] = useState<"30" | "60" | "90" | "custom">("30");
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split("T")[0];
  });
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(["instagram"]);
  const [selectedDeliverables, setSelectedDeliverables] = useState<Record<string, { enabled: boolean; quantity: string }>>({
    reel: { enabled: true, quantity: "12" },
    carousel: { enabled: true, quantity: "6" },
    static_post: { enabled: false, quantity: "6" },
    story: { enabled: false, quantity: "15" },
    video: { enabled: false, quantity: "4" },
    graphic: { enabled: false, quantity: "4" },
  });
  const [creatingContract, setCreatingContract] = useState(false);

  // Campaigns State
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);

  // Mind Taste Memory State
  const [tasteRules, setTasteRules] = useState<any[]>([]);
  const [showAddTasteModal, setShowAddTasteModal] = useState(false);
  const [newTasteCategory, setNewTasteCategory] = useState<"do" | "dont" | "style" | "pacing" | "tone">("dont");
  const [newTasteRule, setNewTasteRule] = useState("");
  const [newTasteReason, setNewTasteReason] = useState("");
  const [savingTasteRule, setSavingTasteRule] = useState(false);
  const [deletingRuleId, setDeletingRuleId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (isLoading) return;
    if (!token || !effectiveAgencyId || !clientId || isSpecialist) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      // 1. Fetch Client Details
      const c = (await clientApi.get(effectiveAgencyId, clientId, token)) as Client;
      setClient(c);
      if (c?.website) {
        setCrawlUrlInput(c.website);
      }

      // 2. Fetch Brand Profile
      try {
        const bp = (await brandProfileApi.get(effectiveAgencyId, clientId, token)) as BrandProfile | null;
        if (bp) {
          setBrandVoice(bp.brand_voice || "");
          setToneExamplesText(Array.isArray(bp.tone_examples) ? bp.tone_examples.join("\n") : (bp.tone_examples as string) || "");
          setTargetAudienceText(Array.isArray(bp.target_audience) ? bp.target_audience.join("\n") : (bp.target_audience as string) || "");
          setContentPillarsText(Array.isArray(bp.content_pillars) ? bp.content_pillars.join("\n") : (bp.content_pillars as string) || "");
          setProhibitedClaimsText(Array.isArray(bp.prohibited_claims) ? bp.prohibited_claims.join("\n") : (bp.prohibited_claims as string) || "");
          setApprovedPhrasesText(Array.isArray(bp.approved_phrases) ? bp.approved_phrases.join("\n") : (bp.approved_phrases as string) || "");
          if (Array.isArray(bp.goals)) {
            setVerifiedOffersText(bp.goals.map((g) => (typeof g === "string" ? g : JSON.stringify(g))).join("\n"));
          } else if (bp.goals && typeof bp.goals === "object") {
            const rawOffers = (bp.goals as any).offers || (bp.goals as any).products || [];
            setVerifiedOffersText(Array.isArray(rawOffers) ? rawOffers.join("\n") : "");
          } else if (typeof bp.goals === "string") {
            setVerifiedOffersText(bp.goals);
          } else {
            setVerifiedOffersText("");
          }
          setIsConfirmed(bp.is_confirmed || false);
        }
      } catch (e) {
        // profile might not exist yet
      }

      // 3. Fetch Contracts
      try {
        const ctList = (await contractApi.list(effectiveAgencyId, clientId, token)) as Contract[];
        setContracts(ctList || []);
      } catch (e) {
        // ignore
      }

      // 4. Fetch Campaigns
      try {
        const campList = (await campaignApi.list(effectiveAgencyId, clientId, token, true)) as Campaign[];
        setCampaigns(campList || []);
      } catch (e) {
        // ignore
      }

      // 5. Fetch Reviewers
      try {
        const revList = (await reviewerApi.list(effectiveAgencyId, clientId, token)) as any[];
        setReviewers(revList || []);
      } catch (e) {
        // ignore
      }

      // 6. Fetch Social Accounts (Phase 5)
      try {
        const socList = await socialApi.list(effectiveAgencyId, clientId, token);
        setSocialAccounts(socList || []);
      } catch (e) {
        // ignore
      }

      // 7. Fetch Mind Taste Memory
      try {
        const rules = await clientApi.getTasteMemory(effectiveAgencyId, clientId, token);
        setTasteRules(Array.isArray(rules) ? rules : []);
      } catch (e) {
        // ignore
      }
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to load client details." });
    } finally {
      setLoading(false);
    }
  }, [token, effectiveAgencyId, clientId, isSpecialist, isLoading]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keyboard escape handler for modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowConnectModal(false);
        setShowInviteModal(false);
        setShowContractModal(false);
        setShowDeleteModal(false);
        setShowAddTasteModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleAddTasteRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !effectiveAgencyId || !clientId || !newTasteRule.trim()) return;
    setSavingTasteRule(true);
    try {
      const created = await clientApi.addTasteRule(
        effectiveAgencyId,
        clientId,
        {
          category: newTasteCategory,
          rule: newTasteRule.trim(),
          reason: newTasteReason.trim() || undefined,
        },
        token
      );
      setTasteRules((prev) => [...prev, created]);
      setNewTasteRule("");
      setNewTasteReason("");
      setShowAddTasteModal(false);
      setNotification({ type: "success", text: "Brand creative taste rule captured successfully!" });
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to add taste rule." });
    } finally {
      setSavingTasteRule(false);
    }
  };

  const handleDeleteTasteRule = async (ruleId: string) => {
    if (!token || !effectiveAgencyId || !clientId) return;
    setDeletingRuleId(ruleId);
    try {
      await clientApi.deleteTasteRule(effectiveAgencyId, clientId, ruleId, token);
      setTasteRules((prev) => prev.filter((r) => r.id !== ruleId));
      setNotification({ type: "success", text: "Taste rule removed from brand memory." });
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to delete taste rule." });
    } finally {
      setDeletingRuleId(null);
    }
  };

  const fetchMonthlyReport = async (m?: number, y?: number) => {
    if (!token || !effectiveAgencyId || !clientId) return;
    setLoadingReport(true);
    try {
      const data = await publishingApi.monthlyReport(
        effectiveAgencyId,
        clientId,
        token,
        m || reportMonth,
        y || reportYear
      );
      setMonthlyReport(data);
    } catch (err: any) {
      console.error("Failed to load monthly report:", err);
    } finally {
      setLoadingReport(false);
    }
  };

  const handleVerifySocial = async () => {
    if (!token || !effectiveAgencyId || !igBusinessId.trim() || !socialAccessToken.trim()) {
      setNotification({ type: "error", text: "Please provide Instagram Business ID and Access Token to test." });
      return;
    }
    setVerifyingToken(true);
    setVerifyResult(null);
    try {
      const res = await socialApi.verify(effectiveAgencyId, clientId, {
        instagram_business_id: igBusinessId.trim(),
        access_token: socialAccessToken.trim(),
      }, token);
      setVerifyResult(res);
      if (res.username && !socialHandle) {
        setSocialHandle(`@${res.username}`);
      }
      setNotification({ type: "success", text: `Connection verified! Target account: @${res.username || res.id}` });
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Meta token verification failed." });
    } finally {
      setVerifyingToken(false);
    }
  };

  const handleExchangeToken = async () => {
    if (!token || !effectiveAgencyId || !shortToken.trim()) {
      setNotification({ type: "error", text: "Please paste a Short-Lived User Token first." });
      return;
    }
    setExchangingToken(true);
    try {
      const res = await socialApi.exchangeToken(effectiveAgencyId, clientId, {
        short_lived_token: shortToken.trim(),
      }, token);
      setSocialAccessToken(res.access_token);
      setShowTokenHelper(false);
      setNotification({ type: "success", text: "60-day Long-Lived Token generated and populated successfully!" });
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Token exchange failed." });
    } finally {
      setExchangingToken(false);
    }
  };

  const handleConnectSocial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !effectiveAgencyId) return;
    setConnectingSocial(true);
    setNotification(null);
    try {
      await socialApi.connect(effectiveAgencyId, clientId, {
        platform: socialPlatform,
        account_name: socialAccountName.trim() || client?.business_name,
        account_handle: socialHandle.trim() || undefined,
        instagram_business_id: igBusinessId.trim() || undefined,
        facebook_page_id: fbPageId.trim() || undefined,
        access_token: socialAccessToken.trim(),
      }, token);
      setShowConnectModal(false);
      setNotification({ type: "success", text: `${socialPlatform.toUpperCase()} account connected for ${client?.business_name}!` });
      const socList = await socialApi.list(effectiveAgencyId, clientId, token);
      setSocialAccounts(socList || []);
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to connect social account." });
    } finally {
      setConnectingSocial(false);
    }
  };

  const handleDeleteSocial = async (accountId: string) => {
    if (!token || !effectiveAgencyId || !confirm("Disconnect this social account?")) return;
    try {
      await socialApi.delete(effectiveAgencyId, clientId, accountId, token);
      setNotification({ type: "success", text: "Social account disconnected." });
      const socList = await socialApi.list(effectiveAgencyId, clientId, token);
      setSocialAccounts(socList || []);
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to disconnect account." });
    }
  };

  const handleAutoPopulateProfile = async () => {
    if (!token || !effectiveAgencyId || !clientId) return;
    const targetUrl = (crawlUrlInput || client?.website || "").trim();
    if (!targetUrl) {
      setNotification({
        type: "error",
        text: "Please provide a client website URL to crawl and analyze.",
      });
      return;
    }

    setAutoPopulating(true);
    setNotification(null);

    try {
      const res = await brandProfileApi.autoPopulate(
        effectiveAgencyId,
        clientId,
        { website_url: targetUrl },
        token
      );

      if (res.brand_voice) setBrandVoice(res.brand_voice);
      if (res.tone_examples?.length) setToneExamplesText(res.tone_examples.join("\n"));
      if (res.content_pillars?.length) setContentPillarsText(res.content_pillars.join("\n"));
      if (res.target_audience?.length) setTargetAudienceText(res.target_audience.join("\n"));
      if (res.prohibited_claims?.length) setProhibitedClaimsText(res.prohibited_claims.join("\n"));
      if (res.approved_phrases?.length) setApprovedPhrasesText(res.approved_phrases.join("\n"));

      setLastCrawlInfo({
        pages: res.crawled_pages_count || 1,
        source: res.source_website || targetUrl,
        urls: res.crawled_urls || [],
      });

      if (!client?.website && targetUrl) {
        setClient((prev) => (prev ? { ...prev, website: targetUrl } : prev));
      }

      setNotification({
        type: "success",
        text: `✨ Brand Intelligence extracted parameters from ${res.source_website} (${res.crawled_pages_count} pages). Review and edit the guidelines below, then click "Lock & Confirm Guidelines".`,
      });
    } catch (err: any) {
      setNotification({
        type: "error",
        text: err.message || "Failed to auto-populate brand profile from website.",
      });
    } finally {
      setAutoPopulating(false);
    }
  };

  const handleSaveBrandProfile = async (confirmProfile = false) => {
    if (!token || !effectiveAgencyId) return;
    setSavingBrand(true);
    setNotification(null);

    const parseLines = (text: string) =>
      text
        .split("\n")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

    const payload = {
      brand_voice: brandVoice,
      tone_examples: parseLines(toneExamplesText),
      target_audience: parseLines(targetAudienceText),
      content_pillars: parseLines(contentPillarsText),
      prohibited_claims: parseLines(prohibitedClaimsText),
      approved_phrases: parseLines(approvedPhrasesText),
      goals: parseLines(verifiedOffersText),
      is_confirmed: confirmProfile || isConfirmed,
    };

    try {
      await brandProfileApi.upsert(effectiveAgencyId, clientId, payload, token);
      const nowConfirmed = confirmProfile || isConfirmed;
      setIsConfirmed(nowConfirmed);
      setBrandJustSaved(confirmProfile ? "confirmed" : "draft");
      setTimeout(() => setBrandJustSaved(null), 5000);
      setNotification({
        type: "success",
        text: confirmProfile
          ? "Brand guidelines locked and confirmed! AI strategists and production specialists will strictly follow this."
          : "Brand profile saved successfully.",
      });
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to save brand profile." });
    } finally {
      setSavingBrand(false);
    }
  };

  const handleInviteReviewer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !effectiveAgencyId || !inviteEmail.trim()) return;
    setInviting(true);
    setNotification(null);
    try {
      const r = (await reviewerApi.invite(effectiveAgencyId, clientId, {
        email: inviteEmail.trim(),
        full_name: inviteFullName.trim() || undefined,
        password: invitePassword.trim() || "ClientPass123!",
      }, token)) as any;
      setReviewers((prev) => [...prev, r]);
      setShowInviteModal(false);
      setInviteEmail("");
      setInviteFullName("");
      setInvitePassword("ClientPass123!");
      setNotification({ type: "success", text: `${r.email} invited as reviewer. Share the /portal link and their password.` });
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to invite reviewer." });
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateStatus = async (newStatus: Client["status"]) => {
    if (!token || !effectiveAgencyId || !client) return;
    setUpdatingStatus(true);
    setNotification(null);
    try {
      await clientApi.update(effectiveAgencyId, clientId, { status: newStatus }, token);
      setClient({ ...client, status: newStatus });
      setNotification({
        type: "success",
        text: `Client status updated to ${newStatus.toUpperCase()}.`,
      });
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to update client status." });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const computeEndDate = (start: string, days: number) => {
    const d = new Date(start + "T00:00:00");
    if (Number.isNaN(d.getTime())) return start;
    d.setDate(d.getDate() + days);
    return d.toISOString().split("T")[0];
  };

  const openCreateContractModal = () => {
    const today = new Date().toISOString().split("T")[0];
    setEditingContractId(null);
    setContractName("Social Media Plan");
    setMonthlyFee("65000");
    setStartDate(today);
    setDurationPreset("30");
    setEndDate(computeEndDate(today, 30));
    setSelectedPlatforms(["instagram"]);
    setSelectedDeliverables({
      reel: { enabled: true, quantity: "12" },
      carousel: { enabled: true, quantity: "6" },
      static_post: { enabled: false, quantity: "6" },
      story: { enabled: false, quantity: "15" },
      video: { enabled: false, quantity: "4" },
      graphic: { enabled: false, quantity: "4" },
    });
    setShowContractModal(true);
  };

  const openEditContractModal = (ct: Contract) => {
    setEditingContractId(ct.id);
    setContractName(ct.name || "Social Media Plan");
    setMonthlyFee(String(ct.monthly_fee_inr ?? 0));
    setStartDate(ct.start_date || new Date().toISOString().split("T")[0]);
    if (ct.end_date) {
      setEndDate(ct.end_date);
      const diff = Math.round(
        (new Date(ct.end_date + "T00:00:00").getTime() - new Date(ct.start_date + "T00:00:00").getTime()) /
          (1000 * 60 * 60 * 24)
      );
      if (diff === 30 || diff === 60 || diff === 90) {
        setDurationPreset(String(diff) as "30" | "60" | "90");
      } else {
        setDurationPreset("custom");
      }
    } else {
      setDurationPreset("30");
      setEndDate(computeEndDate(ct.start_date || new Date().toISOString().split("T")[0], 30));
    }

    const platforms = new Set<string>();
    const nextDeliverables: Record<string, { enabled: boolean; quantity: string }> = {
      reel: { enabled: false, quantity: "12" },
      carousel: { enabled: false, quantity: "6" },
      static_post: { enabled: false, quantity: "6" },
      story: { enabled: false, quantity: "15" },
      video: { enabled: false, quantity: "4" },
      graphic: { enabled: false, quantity: "4" },
    };

    for (const item of ct.scope_items || []) {
      const p = (item.platform || "instagram").toLowerCase();
      platforms.add(p);
      const t = (item.deliverable_type || "reel").toLowerCase();
      nextDeliverables[t] = { enabled: true, quantity: String(item.monthly_quantity || 1) };
    }
    setSelectedPlatforms(platforms.size > 0 ? Array.from(platforms) : ["instagram"]);
    setSelectedDeliverables(nextDeliverables);
    setShowContractModal(true);
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !effectiveAgencyId) return;

    const platforms = selectedPlatforms.length > 0 ? selectedPlatforms : ["instagram"];
    const enabledTypes = Object.entries(selectedDeliverables).filter(([, cfg]) => cfg.enabled);
    if (enabledTypes.length === 0) {
      setNotification({ type: "error", text: "Select at least one deliverable type (e.g., Reels, Carousels, Static Posts, Stories)." });
      return;
    }

    const scope_items = platforms.flatMap((platform) =>
      enabledTypes.map(([deliverable_type, cfg]) => ({
        deliverable_type,
        platform,
        monthly_quantity: Math.max(1, parseInt(cfg.quantity, 10) || 1),
      }))
    );

    const payload = {
      name: contractName.trim() || "Social Media Plan",
      monthly_fee_inr: parseFloat(monthlyFee) || 0,
      start_date: startDate,
      end_date: endDate || null,
      scope_items,
    };

    setCreatingContract(true);
    setNotification(null);

    try {
      if (editingContractId) {
        await contractApi.update(effectiveAgencyId, clientId, editingContractId, payload, token);
        setNotification({ type: "success", text: "Contract updated successfully!" });
      } else {
        await contractApi.create(effectiveAgencyId, clientId, payload, token);
        setNotification({ type: "success", text: "Contract created with deliverable limits!" });
      }
      setShowContractModal(false);
      setEditingContractId(null);
      loadData();
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to save contract." });
    } finally {
      setCreatingContract(false);
    }
  };

  // Find primary contract to compute monthly retainer
  const activeContract = contracts.find((c) => c.status === "active") || contracts[0];
  const monthlyRetainerFee = activeContract?.monthly_fee_inr;

  if (!isLoading && isSpecialist) {
    return null;
  }

  if (isLoading || loading) {
    return (
      <main className="p-8 max-w-7xl mx-auto flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 border-2 border-[#A78BFA] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-mono text-[#6B6A65] dark:text-[#A3A0B0]">Opening client workspace file...</p>
        </div>
      </main>
    );
  }

  if (!client) {
    return (
      <main className="p-8 max-w-7xl mx-auto">
        <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-8 text-center max-w-md mx-auto shadow-2xl">
          <AlertCircle className="w-10 h-10 text-[#E16F7B] mx-auto mb-3" />
          <h2 className="font-heading text-base font-semibold text-[#191919] dark:text-[#F2F0F7]">Client Not Found</h2>
          <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-1 mb-5">
            The requested client workspace does not exist or you do not have permission to access it.
          </p>
          <Link
            href="/clients"
            className="inline-flex items-center gap-2 bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] text-xs font-bold px-4 py-2 rounded-xl transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Clients</span>
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="p-5 md:p-8 space-y-6 max-w-7xl mx-auto min-h-screen">
      {/* ──────────────────────────────────────────────
          Top Breadcrumb & Spatial Context
      ────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 text-xs font-mono text-[#6B6A65] dark:text-[#A3A0B0]">
        <Link href="/clients" className="hover:text-[#A78BFA] flex items-center gap-1.5 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Client Directory</span>
        </Link>
        <span className="text-white/[0.2]">/</span>
        <span className="text-[#191919] dark:text-[#F2F0F7] font-semibold">{client.business_name}</span>
      </div>

      {/* ──────────────────────────────────────────────
          1. Client Header with Arc Spatial Identity
      ────────────────────────────────────────────── */}
      <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 md:p-6 shadow-[0_4px_24px_rgba(0,0,0,0.4)] relative overflow-hidden">
        {/* Subtle Brand Ambient Tint */}
        <div className="absolute top-0 right-0 w-96 h-48 bg-[radial-gradient(ellipse_at_top_right,rgba(167,139,250,0.12),transparent_70%)] pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 relative z-10">
          <div className="flex items-start md:items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#262630] to-[#17171E] border border-black/[0.08] dark:border-white/[0.12] text-[#191919] dark:text-[#F2F0F7] font-mono font-bold text-xl flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
              {client.business_name.charAt(0).toUpperCase()}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight">
                  {client.business_name}
                </h1>
                
                {/* Status Switcher Select */}
                <select
                  value={client.status}
                  disabled={updatingStatus}
                  onChange={(e) => handleUpdateStatus(e.target.value as Client["status"])}
                  className="text-[11px] font-mono font-semibold uppercase tracking-wider px-2.5 py-1 rounded-lg border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 bg-[#F7F6F3] dark:bg-[#101014] text-[#191919] dark:text-[#F2F0F7] border-black/[0.1] dark:border-white/[0.1] shadow-xs"
                  title="Change client status"
                >
                  <option value="onboarding">🔵 Onboarding</option>
                  <option value="active">🟢 Active</option>
                  <option value="paused">🟡 Paused</option>
                  <option value="offboarded">⚪ Offboarded</option>
                </select>

                {isConfirmed && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold bg-[rgba(69,184,138,0.12)] text-[#45B88A] border border-[#45B88A]/25">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Brand Locked</span>
                  </span>
                )}

                {/* Retainer Fee Badge in Tabular JetBrains Mono */}
                {monthlyRetainerFee != null && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold bg-white/[0.04] text-[#A78BFA] border border-black/[0.08] dark:border-white/[0.08] shadow-xs">
                    <span className="text-[#6B6A65] dark:text-[#A3A0B0]">Retainer:</span>
                    <span className="text-[#191919] dark:text-[#F2F0F7] tabular-nums">₹{monthlyRetainerFee.toLocaleString("en-IN")}/mo</span>
                  </span>
                )}
              </div>

              {/* Client Metadata row */}
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] flex flex-wrap items-center gap-2.5 pt-0.5">
                <span className="font-medium text-[#F2F0F7]/90">{client.industry || "General Industry"}</span>
                <span className="text-white/[0.2]">&bull;</span>
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-[#A3A0B0]/70" />
                  <span>{client.location || "Location not set"}</span>
                </span>
                {client.website && (
                  <>
                    <span className="text-white/[0.2]">&bull;</span>
                    <a
                      href={client.website.startsWith("http") ? client.website : `https://${client.website}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#A78BFA] hover:text-[#B69BFF] font-medium font-mono text-[11px] transition-colors"
                    >
                      <Globe className="w-3 h-3" />
                      <span>{client.website.replace(/^https?:\/\//, "")}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Quick Header Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowDeleteModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-[#E16F7B] bg-[rgba(225,111,123,0.1)] hover:bg-[rgba(225,111,123,0.18)] border border-[#E16F7B]/30 transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer"
              title="Delete this client workspace"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
            <Link
              href={`/campaigns?clientId=${client.id}`}
              className="inline-flex items-center gap-2 bg-[#191919] hover:bg-[#2e2e2e] text-white dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] dark:text-[#101014] text-xs font-semibold px-4 py-2 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-white dark:text-[#101014]" />
              <span>Launch Campaign Studio</span>
            </Link>
          </div>
        </div>

        {/* Offboarded Warning Banner */}
        {client.status === "offboarded" && (
          <div className="mt-5 p-3.5 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#6B6A65] dark:text-[#A3A0B0]" />
                <span className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7]">Client Workspace is Offboarded</span>
              </div>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
                Active retainer services ended. You can reactivate or permanently delete this workspace.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => handleUpdateStatus("active")}
                disabled={updatingStatus}
                className="px-3.5 py-1.5 text-xs font-medium bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-white/[0.08] text-[#191919] dark:text-[#F2F0F7] hover:bg-[#262630] rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer"
              >
                Reactivate Workspace
              </button>
              <button
                onClick={() => setShowDeleteModal(true)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium bg-[#E16F7B] hover:bg-[#E16F7B]/90 text-white rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}

        {/* Onboarding Checklist Banner */}
        {client.status === "onboarding" && (
          <div className="mt-5 p-3.5 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-inner">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#69A9D8]" />
                <span className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">Client Onboarding in Progress</span>
              </div>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
                Complete milestones to activate automated retainer delivery.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                <span className="flex items-center gap-1 font-medium text-[#45B88A]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#45B88A]" />
                  Profile Details
                </span>
                <span className={`flex items-center gap-1 font-medium ${isConfirmed ? "text-[#45B88A]" : "text-[#A3A0B0]/60"}`}>
                  {isConfirmed ? <CheckCircle2 className="w-3.5 h-3.5 text-[#45B88A]" /> : <Clock className="w-3.5 h-3.5 text-[#A3A0B0]/60" />}
                  Brand Guidelines Locked
                </span>
                <span className={`flex items-center gap-1 font-medium ${contracts.length > 0 ? "text-[#45B88A]" : "text-[#A3A0B0]/60"}`}>
                  {contracts.length > 0 ? <CheckCircle2 className="w-3.5 h-3.5 text-[#45B88A]" /> : <Clock className="w-3.5 h-3.5 text-[#A3A0B0]/60" />}
                  Contract & Quotas ({contracts.length})
                </span>
                <span className={`flex items-center gap-1 font-medium ${campaigns.length > 0 ? "text-[#45B88A]" : "text-[#A3A0B0]/60"}`}>
                  {campaigns.length > 0 ? <CheckCircle2 className="w-3.5 h-3.5 text-[#45B88A]" /> : <Clock className="w-3.5 h-3.5 text-[#A3A0B0]/60" />}
                  First Campaign ({campaigns.length})
                </span>
              </div>
            </div>

            <button
              onClick={() => handleUpdateStatus("active")}
              disabled={updatingStatus}
              className="inline-flex items-center justify-center gap-1.5 bg-[#45B88A] hover:bg-[#45B88A]/90 text-[#101014] text-xs font-semibold px-4 py-2 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shrink-0 cursor-pointer shadow-[0_1px_8px_rgba(69,184,138,0.3)]"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Complete Onboarding</span>
            </button>
          </div>
        )}

        {/* ──────────────────────────────────────────────
            2. Arc-Inspired Spatial Navigation Tab Strip
        ────────────────────────────────────────────── */}
        <div className="flex items-center gap-1.5 mt-6 border-t border-black/[0.08] dark:border-white/[0.08] pt-3 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab("brand")}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer whitespace-nowrap ${
              activeTab === "brand"
                ? "bg-[#191919] text-white dark:bg-[#F2F0F7] dark:text-[#101014] shadow-xs font-semibold"
                : "text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
            }`}
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${activeTab === "brand" ? "text-white dark:text-[#101014]" : "text-[#A78BFA]"}`} />
            <span>Brand Voice & Parameters</span>
            {isConfirmed && <CheckCircle2 className={`w-3 h-3 ${activeTab === "brand" ? "text-emerald-400 dark:text-emerald-600" : "text-emerald-600 dark:text-[#45B88A]"}`} />}
          </button>
          <button
            onClick={() => setActiveTab("contracts")}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer whitespace-nowrap ${
              activeTab === "contracts"
                ? "bg-[#191919] text-white dark:bg-[#F2F0F7] dark:text-[#101014] shadow-xs font-semibold"
                : "text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
            }`}
          >
            <Layers className={`w-3.5 h-3.5 ${activeTab === "contracts" ? "text-white dark:text-[#101014]" : "text-[#69A9D8]"}`} />
            <span>Contracts &amp; Limits</span>
            <span className={`px-1.5 py-0.2 rounded font-mono text-[11px] ${activeTab === "contracts" ? "bg-white/20 text-white dark:bg-black/15 dark:text-[#101014]" : "bg-black/[0.05] dark:bg-white/[0.06] text-[#6B6A65] dark:text-[#A3A0B0]"}`}>
              {contracts.length}
            </span>
            {contracts.length > 0 && <CheckCircle2 className={`w-3 h-3 ${activeTab === "contracts" ? "text-emerald-400 dark:text-emerald-600" : "text-emerald-600 dark:text-[#45B88A]"}`} />}
          </button>
          <button
            onClick={() => setActiveTab("social")}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer whitespace-nowrap ${
              activeTab === "social"
                ? "bg-[#191919] text-white dark:bg-[#F2F0F7] dark:text-[#101014] shadow-xs font-semibold"
                : "text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
            }`}
          >
            <Share2 className={`w-3.5 h-3.5 ${activeTab === "social" ? "text-white dark:text-[#101014]" : "text-[#A78BFA]"}`} />
            <span>Social & Publishing</span>
            <span className={`px-1.5 py-0.2 rounded font-mono text-[11px] ${activeTab === "social" ? "bg-white/20 text-white dark:bg-black/15 dark:text-[#101014]" : "bg-black/[0.05] dark:bg-white/[0.06] text-[#6B6A65] dark:text-[#A3A0B0]"}`}>
              {socialAccounts.length}
            </span>
            {socialAccounts.length > 0 && <CheckCircle2 className={`w-3 h-3 ${activeTab === "social" ? "text-emerald-400 dark:text-emerald-600" : "text-emerald-600 dark:text-[#45B88A]"}`} />}
          </button>
          <button
            onClick={() => setActiveTab("reviewers")}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer whitespace-nowrap ${
              activeTab === "reviewers"
                ? "bg-[#191919] text-white dark:bg-[#F2F0F7] dark:text-[#101014] shadow-xs font-semibold"
                : "text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
            }`}
          >
            <UserCheck className={`w-3.5 h-3.5 ${activeTab === "reviewers" ? "text-white dark:text-[#101014]" : "text-[#45B88A]"}`} />
            <span>Reviewers</span>
            <span className={`px-1.5 py-0.2 rounded font-mono text-[11px] ${activeTab === "reviewers" ? "bg-white/20 text-white dark:bg-black/15 dark:text-[#101014]" : "bg-black/[0.05] dark:bg-white/[0.06] text-[#6B6A65] dark:text-[#A3A0B0]"}`}>
              {reviewers.length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab("campaigns")}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer whitespace-nowrap ${
              activeTab === "campaigns"
                ? "bg-[#191919] text-white dark:bg-[#F2F0F7] dark:text-[#101014] shadow-xs font-semibold"
                : "text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
            }`}
          >
            <Calendar className={`w-3.5 h-3.5 ${activeTab === "campaigns" ? "text-white dark:text-[#101014]" : "text-[#E5AA58]"}`} />
            <span>Campaign Sprints</span>
            <span className={`px-1.5 py-0.2 rounded font-mono text-[11px] ${activeTab === "campaigns" ? "bg-white/20 text-white dark:bg-black/15 dark:text-[#101014]" : "bg-black/[0.05] dark:bg-white/[0.06] text-[#6B6A65] dark:text-[#A3A0B0]"}`}>
              {campaigns.length}
            </span>
          </button>
          <button
            onClick={() => {
              setActiveTab("reports");
              fetchMonthlyReport();
            }}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer whitespace-nowrap ${
              activeTab === "reports"
                ? "bg-[#191919] text-white dark:bg-[#F2F0F7] dark:text-[#101014] shadow-xs font-semibold"
                : "text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
            }`}
          >
            <BarChart3 className={`w-3.5 h-3.5 ${activeTab === "reports" ? "text-white dark:text-[#101014]" : "text-[#69A9D8]"}`} />
            <span>Performance Audit</span>
          </button>
        </div>
      </div>

      {/* Notifications Banner (Dark Glassmorphic Style) */}
      {notification && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 ${
            notification.type === "success"
              ? "bg-[rgba(69,184,138,0.12)] text-[#45B88A] border-[#45B88A]/30"
              : "bg-[rgba(225,111,123,0.12)] text-[#E16F7B] border-[#E16F7B]/30"
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notification.text}</span>
          </div>
          <button
            onClick={() => setNotification(null)}
            aria-label="Dismiss notification"
            title="Dismiss"
            className="opacity-70 hover:opacity-100 p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ──────────────────────────────────────────────
          TAB 1: BRAND GUIDELINES (Structured Intelligence Canvas)
      ────────────────────────────────────────────── */}
      {activeTab === "brand" && (
        <div className="space-y-5">
          {/* Calm summary card when brand rules are already locked */}
          {isConfirmed && !brandExpanded ? (
            <div className="surface-card rounded-2xl border border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-500/5 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-heading text-sm font-bold text-[#191919] dark:text-[#F2F0F7]">
                    Brand guidelines are locked and ready
                  </h4>
                  <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                    Every campaign draft and post uses these approved rules automatically.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setBrandExpanded(true)}
                  className="px-3.5 py-2 rounded-xl border border-black/[0.1] dark:border-white/[0.1] bg-white dark:bg-[#17171E] hover:bg-black/[0.03] dark:hover:bg-white/[0.06] text-xs font-semibold text-[#191919] dark:text-[#F2F0F7] cursor-pointer whitespace-nowrap"
                >
                  Edit rules
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("contracts")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#191919] hover:bg-[#2F2E2B] dark:bg-[#F2F0F7] dark:hover:bg-white dark:text-[#101014] rounded-xl cursor-pointer transition-colors shadow-xs whitespace-nowrap"
                >
                  <span>Next Step: Contracts</span>
                  <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
                </button>
              </div>
            </div>
          ) : (
          <>
          {/* Auto-fill brand details from website Card */}
          <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 md:p-6 bg-white dark:bg-[#13131A] shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#2383E2]/10 dark:bg-[#A78BFA]/10 border border-[#2383E2]/20 dark:border-[#A78BFA]/20 flex items-center justify-center text-[#2383E2] dark:text-[#A78BFA] shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-heading text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">
                      Auto-fill brand details from website
                    </h4>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[#45B88A]/10 text-[#45B88A] border border-[#45B88A]/20 font-semibold">
                      Live Grounding
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5 leading-relaxed">
                    The Market Research & Brand Intelligence agent crawls the client&apos;s website, extracts brand voice, tone benchmarks, audience segments, and compliance rules, and auto-populates the fields below for your review.
                  </p>
                </div>
              </div>

              {lastCrawlInfo && (
                <div className="text-right shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#45B88A] bg-[#45B88A]/10 px-2.5 py-1 rounded-lg border border-[#45B88A]/20">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Grounding cached ({lastCrawlInfo.pages} page{lastCrawlInfo.pages > 1 ? "s" : ""})</span>
                  </span>
                </div>
              )}
            </div>

            {/* URL Input & Trigger Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
              <div className="relative flex-1">
                <Globe className="w-3.5 h-3.5 text-[#9B9A97] dark:text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  value={crawlUrlInput}
                  onChange={(e) => setCrawlUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full pl-9 pr-3.5 py-2 text-xs bg-[#FBFBFA] dark:bg-[#101014] text-[#191919] dark:text-[#F2F0F7] placeholder-[#9B9A97] dark:placeholder-[#A3A0B0]/40 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#2383E2] dark:focus:border-[#A78BFA] transition-colors"
                />
              </div>

              <button
                type="button"
                disabled={autoPopulating}
                onClick={handleAutoPopulateProfile}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed bg-[#191919] hover:bg-[#2d2d2d] text-white dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] dark:text-[#101014]"
              >
                {autoPopulating ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Crawling & Extracting Brand DNA...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Auto-Populate Brand Profile</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="bg-[rgba(167,139,250,0.08)] border border-[#A78BFA]/20 rounded-2xl p-4 flex items-start gap-3.5 shadow-inner">
            <Sparkles className="w-4 h-4 text-[#A78BFA] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-heading text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">
                Multi-Agent Brand Knowledge Injector
              </h4>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5 leading-relaxed">
                When locked and confirmed, these parameters are compiled directly into the system prompts of the Multi-Agent Campaign Strategist, Scriptwriter, and Compliance Evaluator. Prohibited claims and off-brand phrasing are automatically blocked during generation.
              </p>
            </div>
          </div>

          <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 md:p-6 bg-white dark:bg-[#13131A] shadow-xs space-y-6">
            {/* Brand Voice */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider flex items-center gap-1.5">
                  <Quote className="w-3 h-3 text-[#2383E2] dark:text-[#A78BFA]" />
                  <span>Brand Voice & Core Persona *</span>
                </label>
                <span className="text-[11px] text-[#9B9A97] dark:text-[#A3A0B0]/60 font-mono">System Prompt Core</span>
              </div>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mb-2">
                Describe how the brand communicates with its audience (e.g. &quot;Authoritative yet approachable, relatable Hinglish blend, witty hook-driven&quot;).
              </p>
              <textarea
                rows={3}
                value={brandVoice}
                onChange={(e) => setBrandVoice(e.target.value)}
                placeholder="e.g. Confident, modern conversational tone with smart humor and zero corporate jargon."
                className="w-full bg-[#FBFBFA] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#9B9A97] dark:placeholder-[#A3A0B0]/40 p-3.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#2383E2] dark:focus:border-[#A78BFA] transition-colors"
              />
            </div>

            {/* Tone Examples */}
            <div>
              <label className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider block mb-1.5">
                Tone & Copy Benchmarks (1 per line)
              </label>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mb-2">
                Exemplar sentences or caption hooks that capture the brand vibe perfectly.
              </p>
              <textarea
                rows={3}
                value={toneExamplesText}
                onChange={(e) => setToneExamplesText(e.target.value)}
                placeholder={"\"Excellence isn't a goal, it's our standard operating procedure.\"\n\"No superficial shortcuts, only verified tangible impact.\""}
                className="w-full bg-[#FBFBFA] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#9B9A97] dark:placeholder-[#A3A0B0]/40 p-3.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#2383E2] dark:focus:border-[#A78BFA] transition-colors font-mono"
              />
            </div>

            {/* 2-Column Grid: Content Pillars & Target Audience */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3 h-3 text-[#2383E2]" />
                  <span>Content Pillars (1 per line)</span>
                </label>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mb-2">
                  The primary strategic narrative buckets repeated across monthly sprints.
                </p>
                <textarea
                  rows={4}
                  value={contentPillarsText}
                  onChange={(e) => setContentPillarsText(e.target.value)}
                  placeholder={"Industry Insights & Busting Myths\nRelatable Work Humor & Trends\nBehind The Scenes\nCustomer Transformation Stories\nQuick Tips & Frameworks"}
                  className="w-full bg-[#FBFBFA] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#9B9A97] dark:placeholder-[#A3A0B0]/40 p-3.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#2383E2] dark:focus:border-[#A78BFA] transition-colors"
                />
              </div>

              <div>
                <label className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                  <Target className="w-3 h-3 text-[#E5AA58]" />
                  <span>Target Audience & Demographic</span>
                </label>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mb-2">
                  Demographic profiles, geography, and psychographic pain points.
                </p>
                <textarea
                  rows={4}
                  value={targetAudienceText}
                  onChange={(e) => setTargetAudienceText(e.target.value)}
                  placeholder={"Core target demographic, geographic regions, and customer pain points\nKey interests, buying behavior, and motivations\nActive social platforms and preferred content formats"}
                  className="w-full bg-[#FBFBFA] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#9B9A97] dark:placeholder-[#A3A0B0]/40 p-3.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#2383E2] dark:focus:border-[#A78BFA] transition-colors"
                />
              </div>
            </div>

            {/* 2-Column Guardrails: Prohibited Claims & Approved Phrases */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-[rgba(225,111,123,0.05)] p-4.5 rounded-xl border border-[#E16F7B]/20 border-l-2 border-l-[#E16F7B]">
                <div className="flex items-center gap-2 text-[#E16F7B] font-semibold text-xs mb-1">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Prohibited Claims & Forbidden Words (1 per line)</span>
                </div>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mb-2.5">
                  Breiva compliance engine will strictly flag and block drafts containing these.
                </p>
                <textarea
                  rows={3}
                  value={prohibitedClaimsText}
                  onChange={(e) => setProhibitedClaimsText(e.target.value)}
                  placeholder={"100% guaranteed results\nCheapest in market\nInstant guaranteed outcome\nUnverified performance claims"}
                  className="w-full bg-[#FBFBFA] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#9B9A97] dark:placeholder-[#A3A0B0]/40 p-3 rounded-xl border border-[#E16F7B]/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#E16F7B] transition-colors"
                />
              </div>

              <div className="bg-[rgba(69,184,138,0.05)] p-4.5 rounded-xl border border-[#45B88A]/20 border-l-2 border-l-[#45B88A]">
                <div className="flex items-center gap-2 text-[#45B88A] font-semibold text-xs mb-1">
                  <CheckCheck className="w-4 h-4" />
                  <span>Approved Taglines & Required Phrases</span>
                </div>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mb-2.5">
                  Mandatory slogans, hashtags, or legal disclaimers.
                </p>
                <textarea
                  rows={3}
                  value={approvedPhrasesText}
                  onChange={(e) => setApprovedPhrasesText(e.target.value)}
                  placeholder={"Engineered for Excellence\nAvailable exclusively at official channels\nT&C Apply"}
                  className="w-full bg-[#FBFBFA] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#9B9A97] dark:placeholder-[#A3A0B0]/40 p-3 rounded-xl border border-[#45B88A]/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#45B88A] transition-colors"
                />
              </div>
            </div>

            {/* Verified Offers / Menu / Product Catalog */}
            <div className="bg-[rgba(167,139,250,0.05)] p-4.5 rounded-xl border border-[#A78BFA]/20 border-l-2 border-l-[#A78BFA]">
              <div className="flex items-center gap-2 text-[#A78BFA] font-semibold text-xs mb-1">
                <Sparkles className="w-4 h-4" />
                <span>Verified Offers, Menu Items & Product Catalog (1 per line)</span>
              </div>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mb-2.5">
                Approved dishes, products, services, or offers that AI Strategists &amp; Content Writers are allowed to feature without inventing claims.
              </p>
              <textarea
                rows={3}
                value={verifiedOffersText}
                onChange={(e) => setVerifiedOffersText(e.target.value)}
                placeholder={"Red and White Quinoa Salad\nChicken Keema Cornetto\nSpiced Mango Martini\nWeekend Chef Tasting Menu"}
                className="w-full bg-[#FBFBFA] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#9B9A97] dark:placeholder-[#A3A0B0]/40 p-3 rounded-xl border border-[#A78BFA]/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] transition-colors"
              />
            </div>

            {/* Save Action Buttons */}
            <div className="pt-4 border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  id="confirmCheck"
                  checked={isConfirmed}
                  onChange={(e) => setIsConfirmed(e.target.checked)}
                  className="rounded border-black/[0.2] dark:border-white/[0.2] bg-[#FBFBFA] dark:bg-[#101014] text-[#191919] dark:text-[#A78BFA] focus:ring-black dark:focus:ring-[#A78BFA] cursor-pointer"
                />
                <label htmlFor="confirmCheck" className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7] cursor-pointer">
                  Mark as Confirmed & Locked with Client
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {brandJustSaved === "confirmed" && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-[#45B88A] border border-emerald-500/30">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirmed &amp; Locked
                  </span>
                )}
                {brandJustSaved === "draft" && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-500/15 text-blue-700 dark:text-[#69A9D8] border border-blue-500/30">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Draft Saved
                  </span>
                )}
                <button
                  type="button"
                  disabled={savingBrand}
                  onClick={() => handleSaveBrandProfile(false)}
                  className="surface-card surface-card-hover px-4 py-2 text-xs font-medium text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#191919] dark:hover:text-[#F2F0F7] rounded-xl cursor-pointer border border-black/[0.08] dark:border-white/[0.08]"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={savingBrand || isBrandLockedClean}
                  onClick={async () => {
                    await handleSaveBrandProfile(true);
                    setLockedSnapshot(currentBrandSnapshot);
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 ${
                    isBrandLockedClean
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-[#45B88A] border border-emerald-500/35 cursor-default opacity-95"
                      : "text-white bg-[#191919] hover:bg-[#2e2e2e] dark:text-[#101014] dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] shadow-xs cursor-pointer"
                  }`}
                >
                  {isConfirmed && !savingBrand ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#45B88A]" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {savingBrand
                      ? "Saving..."
                      : isBrandLockedClean
                      ? "Locked & Confirmed"
                      : "Lock & Confirm Guidelines"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("contracts")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#191919] hover:bg-[#2F2E2B] dark:bg-[#F2F0F7] dark:hover:bg-white dark:text-[#101014] rounded-xl cursor-pointer transition-colors shadow-xs"
                >
                  <span>Next Step: Contracts</span>
                  <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
                </button>
              </div>
            </div>
          </div>
          </>
          )}

          {/* ── Mind Continuous Brand Memory ("Taste Capture") Card ── */}
          <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 md:p-6 shadow-[0_4px_24px_rgba(0,0,0,0.4)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-black/[0.08] dark:border-white/[0.08]">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#A78BFA]/10 border border-[#A78BFA]/20 flex items-center justify-center text-[#A78BFA] shrink-0">
                  <Brain className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">
                      Mind Continuous Brand Memory (Taste Capture)
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#A78BFA]/10 text-[#A78BFA] border border-[#A78BFA]/30">
                      <Sparkles className="w-3 h-3 text-[#A78BFA]" />
                      Breiva AI Memory Active
                    </span>
                  </div>
                  <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5 max-w-2xl">
                    Every manager rejection and client change request is analyzed automatically to capture durable creative rules (dos, don&apos;ts, pacing, and styling nuances). These rules are automatically compiled into future Campaign Studio generations.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAddTasteModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#EFEFED] dark:bg-[#20202A] hover:bg-[#282836] text-[#A78BFA] border border-[#A78BFA]/30 transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer whitespace-nowrap self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5 text-[#A78BFA]" />
                <span>Add Taste Rule</span>
              </button>
            </div>

            {/* List of Captured Rules */}
            {tasteRules.length === 0 ? (
              <div className="py-10 text-center space-y-2 border border-black/[0.06] dark:border-white/[0.06] border-dashed rounded-xl bg-[#101014]/40 p-6">
                <Sparkles className="w-6 h-6 text-[#A78BFA]/60 mx-auto" />
                <h4 className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">No creative taste rules captured yet</h4>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] max-w-md mx-auto leading-relaxed">
                  As managers reject internal drafts in Specialist Workbench or clients request revisions via the Magic-Link Review Room, Mind automatically parses and saves creative taste benchmarks here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] px-1">
                  <span>{tasteRules.length} Active Taste {tasteRules.length === 1 ? "Rule" : "Rules"} Compiled into Campaign Strategist</span>
                  <span className="text-[#45B88A] flex items-center gap-1 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#45B88A]" />
                    Auto-enforced
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  {tasteRules.map((rule) => {
                    const cat = (rule.category || "style").toLowerCase();
                    const badgeStyles =
                      cat === "do"
                        ? "bg-[#45B88A]/10 text-[#45B88A] border-[#45B88A]/30"
                        : cat === "dont"
                        ? "bg-[#E16F7B]/10 text-[#E16F7B] border-[#E16F7B]/30"
                        : cat === "pacing"
                        ? "bg-[#69A9D8]/10 text-[#69A9D8] border-[#69A9D8]/30"
                        : cat === "tone"
                        ? "bg-[#E5AA58]/10 text-[#E5AA58] border-[#E5AA58]/30"
                        : "bg-[#A78BFA]/10 text-[#A78BFA] border-[#A78BFA]/30";

                    return (
                      <div
                        key={rule.id}
                        className="p-3.5 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06] hover:border-white/[0.12] transition-colors flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold uppercase tracking-wider border ${badgeStyles}`}>
                              {cat === "dont" ? "Don't" : cat}
                            </span>
                            <span className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7] leading-snug">
                              {rule.rule}
                            </span>
                          </div>
                          {rule.reason && (
                            <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] leading-relaxed pl-1">
                              {rule.reason}
                            </p>
                          )}
                          <div className="flex items-center gap-3 text-[11px] font-mono text-[#A3A0B0]/60 pl-1">
                            <span>Source: {rule.source ? rule.source.replace("_", " ") : "Manual"}</span>
                            {rule.created_at && (
                              <span>&bull; {new Date(rule.created_at).toLocaleDateString()}</span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteTasteRule(rule.id)}
                          disabled={deletingRuleId === rule.id}
                          className="text-[#A3A0B0]/60 hover:text-[#E16F7B] p-1.5 rounded-lg hover:bg-white/[0.04] transition-colors cursor-pointer shrink-0"
                          title="Remove Rule"
                        >
                          {deletingRuleId === rule.id ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#E16F7B]" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────
          TAB 2: CONTRACTS & SCOPE QUOTAS
      ────────────────────────────────────────────── */}
      {activeTab === "contracts" && (
        <div className="space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-black/[0.08] dark:border-white/[0.08]">
            <div>
              <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">
                Client Contracts &amp; Deliverable Limits
              </h3>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                Set the exact deliverables included in each client plan so Breiva never creates out-of-scope work.
              </p>
            </div>
            <button
              onClick={openCreateContractModal}
              className="inline-flex items-center gap-1.5 bg-[#191919] hover:bg-[#2e2e2e] text-white dark:bg-[#A78BFA]/10 dark:hover:bg-[#A78BFA]/20 dark:text-[#A78BFA] dark:border dark:border-[#A78BFA]/30 text-xs font-semibold px-4 py-2 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-white dark:text-[#A78BFA]" />
              <span>Create Contract</span>
            </button>
          </div>

          {contracts.length === 0 ? (
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-12 text-center bg-white dark:bg-[#13131A] shadow-xs">
              <Layers className="w-8 h-8 text-[#9B9A97] dark:text-[#A3A0B0]/50 mx-auto mb-3" />
              <h4 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">No active contracts</h4>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] max-w-sm mx-auto mt-1 mb-5">
                Create a contract specifying the duration, platforms, and exact deliverable counts (e.g. 12 Reels, 6 Carousels, 15 Stories).
              </p>
              <button
                onClick={openCreateContractModal}
                className="inline-flex items-center gap-1.5 bg-[#191919] hover:bg-[#2e2e2e] text-white dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] dark:text-[#101014] text-xs font-semibold px-4 py-2 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-white dark:text-[#101014]" />
                <span>Create Contract</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {contracts.map((ct) => (
                <div key={ct.id} className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 md:p-6 shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-black/[0.08] dark:border-white/[0.08]">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h4 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">{ct.name}</h4>
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-semibold uppercase bg-[rgba(69,184,138,0.12)] text-[#45B88A] border border-[#45B88A]/25">
                          {ct.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-1">
                        {ct.start_date}
                        {ct.end_date ? ` → ${ct.end_date}` : ""} &bull; {ct.revision_allowance} Revisions Included
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEditContractModal(ct)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#191919] dark:text-[#F2F0F7] bg-black/[0.04] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.12] border border-black/[0.08] dark:border-white/[0.1] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!token || !activeAgencyId) return;
                          if (!window.confirm(`Delete contract "${ct.name}" permanently?`)) return;
                          try {
                            await contractApi.delete(activeAgencyId, clientId, ct.id, token);
                            setContracts((prev) => prev.filter((item) => item.id !== ct.id));
                          } catch (err: any) {
                            alert(err?.message || "Failed to delete contract.");
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 cursor-pointer"
                        title="Delete contract"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                      <div className="text-right">
                        <div className="text-[11px] font-mono uppercase text-[#6B6A65] dark:text-[#A3A0B0]">Monthly Fee</div>
                        <div className="text-xl font-bold text-[#191919] dark:text-[#F2F0F7] tabular-nums font-mono mt-0.5">
                          ₹{(ct.monthly_fee_inr || 0).toLocaleString("en-IN")}
                          <span className="text-xs font-normal text-[#6B6A65] dark:text-[#A3A0B0]"> / mo</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Scope Items Breakdown */}
                  <div className="pt-4">
                    <h5 className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-3">
                      Contracted Deliverables & Quota Cap
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {ct.scope_items && ct.scope_items.length > 0 ? (
                        ct.scope_items.map((item, idx) => (
                          <div key={idx} className="bg-[#F7F6F3] dark:bg-[#101014] rounded-xl p-3.5 border border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between shadow-inner">
                            <div>
                              <div className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7] capitalize">
                                {item.deliverable_type}s
                              </div>
                              <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase mt-0.5">{item.platform}</div>
                            </div>
                            <div className="text-right">
                              <span className="text-lg font-bold text-[#A78BFA] tabular-nums font-mono">{item.monthly_quantity}</span>
                              <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] block">/ month</span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">Standard 30 reels/month active.</div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setActiveTab("social")}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#191919] hover:bg-[#2F2E2B] dark:bg-[#F2F0F7] dark:hover:bg-white dark:text-[#101014] rounded-xl cursor-pointer transition-colors shadow-xs"
            >
              <span>Next Step: Social &amp; Publishing</span>
              <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
            </button>
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────
          TAB 3: CAMPAIGN SPRINTS
      ────────────────────────────────────────────── */}
      {activeTab === "campaigns" && (
        <div className="space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-black/[0.08] dark:border-white/[0.08]">
            <div>
              <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">
                Campaign Sprints for {client.business_name}
              </h3>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                Every monthly cycle features a dedicated AI-orchestrated plan with 30 day-by-day deliverables and hooks.
              </p>
            </div>
            <Link
              href={`/campaigns?clientId=${client.id}`}
              className="inline-flex items-center gap-1.5 bg-[rgba(167,139,250,0.12)] hover:bg-[rgba(167,139,250,0.2)] text-[#A78BFA] border border-[#A78BFA]/30 text-xs font-medium px-4 py-2 rounded-xl transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
              <span>Generate Sprint</span>
            </Link>
          </div>

          {campaigns.length === 0 ? (
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-12 text-center shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
              <Calendar className="w-8 h-8 text-[#A3A0B0]/50 mx-auto mb-3" />
              <h4 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">No campaigns created yet</h4>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] max-w-sm mx-auto mt-1 mb-5">
                Generate your first 30-day content calendar with Breiva AI. All deliverables are automatically mapped to the brand tone.
              </p>
              <Link
                href={`/campaigns?clientId=${client.id}`}
                className="inline-flex items-center gap-1.5 bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] text-xs font-semibold px-4 py-2 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-[0_1px_10px_rgba(167,139,250,0.3)]"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Generate Plan with AI</span>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {campaigns.map((camp) => (
                <div key={camp.id} className="surface-card surface-card-hover rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 flex flex-col justify-between shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-[11px] font-mono font-semibold text-[#A78BFA] uppercase tracking-wider bg-[rgba(167,139,250,0.1)] px-2 py-0.5 rounded border border-[#A78BFA]/20">
                        {camp.period_month && camp.period_year ? `${camp.period_month}/${camp.period_year}` : "Sprint"}
                      </span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-semibold capitalize bg-[#EFEFED] dark:bg-[#20202A] text-[#6B6A65] dark:text-[#A3A0B0] border border-black/[0.08] dark:border-white/[0.08]">
                        {String(camp.status || "planning").replace(/_/g, " ")}
                      </span>
                    </div>
                    <h4 className="font-heading text-xs font-semibold text-[#191919] dark:text-[#F2F0F7] mb-1">{camp.name}</h4>
                    <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] line-clamp-2 leading-relaxed">{camp.objective || "Standard monthly content sprint."}</p>
                  </div>
                  <div className="pt-3.5 mt-4 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between">
                    <span className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">Created {new Date(camp.created_at).toLocaleDateString()}</span>
                    <Link
                      href={`/campaign-plans?campaignId=${camp.id}`}
                      className="text-xs font-medium text-[#2383E2] dark:text-[#A78BFA] hover:underline flex items-center gap-1 transition-colors"
                    >
                      <span>Open Campaign Plan</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ──────────────────────────────────────────────
          TAB 4: CLIENT REVIEWERS
      ────────────────────────────────────────────── */}
      {activeTab === "reviewers" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-black/[0.08] dark:border-white/[0.08]">
            <div>
              <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">Client Reviewers</h3>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                Stakeholders log into <span className="text-[#A78BFA] font-mono font-medium">/portal</span> to preview deliverables, leave frame-accurate notes, and sign off.
              </p>
            </div>
            <button
              onClick={() => setShowInviteModal(true)}
              className="inline-flex items-center gap-1.5 bg-[rgba(167,139,250,0.12)] hover:bg-[rgba(167,139,250,0.2)] text-[#A78BFA] border border-[#A78BFA]/30 text-xs font-medium px-4 py-2 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Invite Reviewer</span>
            </button>
          </div>

          {reviewers.length === 0 ? (
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-12 text-center shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
              <UserCheck className="w-8 h-8 text-[#9B9A97] dark:text-[#A3A0B0]/50 mx-auto mb-3" />
              <h4 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">No reviewers yet</h4>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] max-w-sm mx-auto mt-1 mb-5">
                Invite your client point-of-contact to review and approve content in a clean, distraction-free portal.
              </p>
              <button
                onClick={() => setShowInviteModal(true)}
                className="inline-flex items-center gap-1.5 bg-[#191919] hover:bg-[#2e2e2e] text-white dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] dark:text-[#101014] text-xs font-semibold px-4 py-2 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-white dark:text-[#101014]" />
                <span>Invite First Reviewer</span>
              </button>
            </div>
          ) : (
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] overflow-hidden shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
              <div className="divide-y divide-white/[0.05]">
                {reviewers.map((r) => (
                  <div key={r.id} className="flex items-center justify-between p-4 hover:bg-white/[0.03] transition-colors">
                    <div className="flex items-center gap-3.5">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#262630] to-[#17171E] text-[#191919] dark:text-[#F2F0F7] border border-black/[0.1] dark:border-white/[0.1] font-mono font-semibold text-xs flex items-center justify-center shrink-0 shadow-inner">
                        {(r.full_name || r.email).charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7]">{r.full_name || "Client Reviewer"}</p>
                        <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] flex items-center gap-1 font-mono">
                          <Mail className="w-3 h-3 text-[#A3A0B0]/60" />
                          <span>{r.email}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[rgba(167,139,250,0.12)] text-[#A78BFA] border border-[#A78BFA]/20">
                        <UserCheck className="w-3 h-3" />
                        <span>Client Reviewer</span>
                      </span>
                      <a
                        href="/portal"
                        target="_blank"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#191919] dark:text-[#F2F0F7] hover:text-[#A78BFA] surface-card surface-card-hover rounded-xl border border-black/[0.08] dark:border-white/[0.08] transition-colors"
                      >
                        <Eye className="w-3 h-3 text-[#A78BFA]" />
                        <span>Portal</span>
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setActiveTab("social")}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#191919] hover:bg-[#2F2E2B] dark:bg-[#F2F0F7] dark:hover:bg-white dark:text-[#101014] rounded-xl cursor-pointer transition-colors shadow-xs"
            >
              <span>Next Step: Social &amp; Publishing</span>
              <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
            </button>
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────
          TAB 5: SOCIAL ACCOUNTS & PUBLISHING
      ────────────────────────────────────────────── */}
      {activeTab === "social" && (
        <div className="space-y-5">
          {/* Proactive Token Health Warnings */}
          {socialAccounts.some((a) => a.token_status === "expired" || a.is_expired) && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-700 dark:text-rose-400 shadow-xs animate-in fade-in duration-200">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                <div>
                  <h4 className="font-heading text-xs font-bold text-rose-800 dark:text-rose-300">
                    Meta OAuth Token Expired — Action Required
                  </h4>
                  <p className="text-[11px] text-rose-700/90 dark:text-rose-400/90 mt-0.5 leading-relaxed">
                    One or more connected social accounts have expired. Scheduled publishing and automated comment replies are paused until you re-authorize the account.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={connectingViaMeta}
                onClick={handleMetaOAuthRedirect}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs cursor-pointer shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${connectingViaMeta ? "animate-spin" : ""}`} />
                <span>{connectingViaMeta ? "Connecting..." : "Reconnect Meta Now"}</span>
              </button>
            </div>
          )}

          {!socialAccounts.some((a) => a.token_status === "expired" || a.is_expired) &&
            socialAccounts.some((a) => a.token_status === "expiring_soon") && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-800 dark:text-amber-400 shadow-xs animate-in fade-in duration-200">
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                  <div>
                    <h4 className="font-heading text-xs font-bold text-amber-900 dark:text-amber-300">
                      Meta OAuth Token Expiring Soon (Within 14 Days)
                    </h4>
                    <p className="text-[11px] text-amber-800/90 dark:text-amber-400/90 mt-0.5 leading-relaxed">
                      Your 60-day Meta token will expire shortly. Re-authorizing now avoids any interruptions to queued deliverables and performance telemetry.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={connectingViaMeta}
                  onClick={handleMetaOAuthRedirect}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${connectingViaMeta ? "animate-spin" : ""}`} />
                  <span>{connectingViaMeta ? "Connecting..." : "Renew Token Authorization"}</span>
                </button>
              </div>
            )}

          {/* Integration Banner */}
          <div className="bg-[#2383E2]/10 dark:bg-[rgba(167,139,250,0.08)] border border-[#2383E2]/20 dark:border-[#A78BFA]/20 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 shadow-xs">
            <div className="flex items-start gap-3">
              <Share2 className="w-4 h-4 text-[#2383E2] dark:text-[#A78BFA] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-heading text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">
                  Multi-Client Social Publishing Integration
                </h4>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5 leading-relaxed">
                  Connect Instagram Business and Facebook accounts strictly for <strong>{client?.business_name}</strong>.
                  All credentials and access tokens are isolated per client with proactive 60-day expiration tracking.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={connectingViaMeta}
                onClick={handleMetaOAuthRedirect}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-600 via-indigo-600 to-pink-600 hover:from-blue-500 hover:via-indigo-500 hover:to-pink-500 text-white text-xs font-semibold px-4 py-2 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{connectingViaMeta ? "Opening Meta..." : "Connect with Meta"}</span>
              </button>
              <button
                onClick={() => {
                  setSocialAccountName(client?.business_name || "");
                  setVerifyResult(null);
                  setShowConnectModal(true);
                }}
                className="inline-flex items-center gap-1.5 bg-black/[0.04] hover:bg-black/[0.08] text-[#191919] dark:bg-[#A78BFA]/10 dark:hover:bg-[#A78BFA]/20 dark:text-[#A78BFA] border border-black/[0.08] dark:border-[#A78BFA]/30 text-xs font-medium px-3.5 py-2 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 cursor-pointer"
                title="Manual token configuration"
              >
                <span>Manual Token</span>
              </button>
            </div>
          </div>

          {socialAccounts.length === 0 ? (
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-12 text-center shadow-xs bg-white dark:bg-[#17171E]">
              <div className="flex items-center justify-center gap-2 mb-3 text-[#6B6A65] dark:text-[#A3A0B0]/60">
                <FacebookIcon className="w-7 h-7 text-blue-500" />
                <span className="text-xl font-light text-slate-400">+</span>
                <InstagramIcon className="w-7 h-7 text-pink-500" />
              </div>
              <h4 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">No Social Accounts Connected</h4>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] max-w-sm mx-auto mt-1 mb-6">
                Connect {client?.business_name}&apos;s Instagram Business Account or Facebook Page for automated 1-click publishing.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={connectingViaMeta}
                  onClick={handleMetaOAuthRedirect}
                  className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-600 via-indigo-600 to-pink-600 hover:from-blue-500 hover:via-indigo-500 hover:to-pink-500 text-white text-xs font-semibold px-5 py-2.5 rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{connectingViaMeta ? "Redirecting to Meta..." : "1-Click Connect with Meta"}</span>
                </button>
                <button
                  onClick={() => {
                    setSocialAccountName(client?.business_name || "");
                    setVerifyResult(null);
                    setShowConnectModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 bg-black/[0.04] hover:bg-black/[0.08] text-[#191919] border border-black/[0.08] dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:text-slate-400 dark:border-white/[0.08] text-xs font-medium px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
                >
                  <span>Manual Setup</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {socialAccounts.map((account) => {
                const isIg = account.platform === "instagram";
                const isExpired = account.token_status === "expired" || account.is_expired;
                const isExpiringSoon = !isExpired && account.token_status === "expiring_soon";

                return (
                  <div key={account.id} className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 flex flex-col justify-between shadow-xs bg-white dark:bg-[#17171E] text-[#191919] dark:text-[#F2F0F7]">
                    <div>
                      <div className="flex items-center justify-between mb-3.5">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-white border border-black/[0.1] dark:border-white/[0.1] shadow-inner ${
                            isIg ? "bg-gradient-to-tr from-purple-600 to-pink-500" : "bg-blue-600"
                          }`}>
                            {isIg ? <InstagramIcon className="w-4 h-4" /> : <FacebookIcon className="w-4 h-4" />}
                          </div>
                          <div>
                            <h4 className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7] flex items-center gap-1.5">
                              {account.account_handle || account.account_name || "Connected Profile"}
                              {!isExpired && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                            </h4>
                            <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] capitalize font-mono">
                              {account.platform} Business Account
                            </p>
                          </div>
                        </div>

                        {/* Token Health Badge */}
                        {isExpired ? (
                          <span className="text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/30 px-2 py-0.5 rounded uppercase flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" />
                            <span>Expired</span>
                          </span>
                        ) : isExpiringSoon ? (
                          <span className="text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded uppercase flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{account.days_remaining}d Left</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded uppercase flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Active ({account.days_remaining ?? 60}d)</span>
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5 text-xs text-[#6B6A65] dark:text-[#A3A0B0] pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
                        {account.instagram_business_id && (
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#6B6A65] dark:text-[#A3A0B0]/70">Instagram Business ID:</span>
                            <span className="font-mono text-[#191919] dark:text-[#F2F0F7]">{account.instagram_business_id}</span>
                          </div>
                        )}
                        {account.facebook_page_id && (
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#6B6A65] dark:text-[#A3A0B0]/70">Facebook Page ID:</span>
                            <span className="font-mono text-[#191919] dark:text-[#F2F0F7]">{account.facebook_page_id}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#6B6A65] dark:text-[#A3A0B0]/70">Token Status:</span>
                          <span className={`font-mono text-[11px] font-medium ${
                            isExpired
                              ? "text-rose-600 dark:text-rose-400 font-bold"
                              : isExpiringSoon
                              ? "text-amber-600 dark:text-amber-400 font-semibold"
                              : "text-emerald-600 dark:text-emerald-400"
                          }`}>
                            {account.health_message || (account.days_remaining !== undefined && account.days_remaining !== null ? `${account.days_remaining} days remaining` : "Token Active")}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#6B6A65] dark:text-[#A3A0B0]/70">Tenant Workspace:</span>
                          <span className="text-purple-600 dark:text-[#A78BFA] font-medium">{client?.business_name}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 mt-4 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between">
                      {isExpired || isExpiringSoon ? (
                        <button
                          type="button"
                          onClick={handleMetaOAuthRedirect}
                          className="text-xs font-semibold text-purple-600 dark:text-[#A78BFA] hover:underline flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{isExpired ? "Reconnect Account" : "Renew Authorization"}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">
                          Meta OAuth 2.0 Secure
                        </span>
                      )}
                      <button
                        onClick={() => handleDeleteSocial(account.id)}
                        className="text-xs font-medium text-rose-500 hover:text-rose-600 dark:text-[#E16F7B] hover:underline cursor-pointer"
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex justify-end pt-2">
            <Link
              href={`/campaigns?clientId=${client.id}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#191919] hover:bg-[#2e2e2e] dark:text-[#101014] dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] rounded-xl cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ready: Generate Campaign</span>
            </Link>
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────
          TAB 6: DELIVERY & MONTHLY PERFORMANCE REPORT
      ────────────────────────────────────────────── */}
      {activeTab === "reports" && (
        <div className="space-y-5">
          <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
            <div>
              <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#A78BFA]" />
                <span>Monthly Campaign Delivery Report</span>
              </h3>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                Audit contract quota fulfillment and summarize published campaign assets for {client?.business_name}.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={reportMonth}
                onChange={(e) => {
                  const m = parseInt(e.target.value, 10);
                  setReportMonth(m);
                  fetchMonthlyReport(m, reportYear);
                }}
                className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7] bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl px-3 py-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {new Date(2026, m - 1, 1).toLocaleString("en-US", { month: "long" })}
                  </option>
                ))}
              </select>

              <select
                value={reportYear}
                onChange={(e) => {
                  const y = parseInt(e.target.value, 10);
                  setReportYear(y);
                  fetchMonthlyReport(reportMonth, y);
                }}
                className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7] bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl px-3 py-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40"
              >
                <option value={2026}>2026</option>
                <option value={2025}>2025</option>
              </select>

              <button
                onClick={() => fetchMonthlyReport()}
                className="p-1.5 text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] surface-card surface-card-hover rounded-xl border border-black/[0.08] dark:border-white/[0.08] transition-colors cursor-pointer"
                title="Refresh Report"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingReport ? "animate-spin text-[#A78BFA]" : ""}`} />
              </button>
            </div>
          </div>

          {loadingReport ? (
            <div className="py-12 text-center text-[#6B6A65] dark:text-[#A3A0B0] text-xs flex flex-col items-center justify-center">
              <RefreshCw className="w-5 h-5 animate-spin text-[#A78BFA] mb-2" />
              <span>Generating monthly performance audit...</span>
            </div>
          ) : monthlyReport ? (
            <div className="space-y-4">
              {/* 4 Metric Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="surface-card p-4.5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                  <span className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Contract Quota</span>
                  <div className="text-xl md:text-2xl font-bold text-[#191919] dark:text-[#F2F0F7] mt-1 tabular-nums font-mono">
                    {monthlyReport.deliverables_delivered} / {monthlyReport.total_scope_quota}
                  </div>
                  <span className="text-[11px] text-[#45B88A] font-medium mt-1 inline-block font-mono">
                    {monthlyReport.quota_fulfillment_rate}% fulfilled
                  </span>
                </div>

                <div className="surface-card p-4.5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                  <span className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Published Live</span>
                  <div className="text-xl md:text-2xl font-bold text-[#A78BFA] mt-1 tabular-nums font-mono">
                    {monthlyReport.deliverables_published}
                  </div>
                  <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1 inline-block">
                    With verified public links
                  </span>
                </div>

                <div className="surface-card p-4.5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                  <span className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Total Impressions</span>
                  <div className="text-xl md:text-2xl font-bold text-[#191919] dark:text-[#F2F0F7] mt-1 tabular-nums font-mono">
                    {monthlyReport.total_views > 0 ? monthlyReport.total_views.toLocaleString("en-IN") : "—"}
                  </div>
                  <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1 inline-block font-mono">
                    {monthlyReport.total_likes.toLocaleString("en-IN")} total likes
                  </span>
                </div>

                <div className="surface-card p-4.5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                  <span className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Engagement Rate</span>
                  <div className="text-xl md:text-2xl font-bold text-[#45B88A] mt-1 tabular-nums font-mono">
                    {monthlyReport.avg_engagement_rate}%
                  </div>
                  <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1 inline-block">
                    Likes & comments ratio
                  </span>
                </div>
              </div>

              {/* Executive Summary Card */}
              <div className="surface-card border border-black/[0.08] dark:border-white/[0.08] p-5 rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                  <h4 className="text-[11px] font-mono font-semibold text-[#A78BFA] uppercase tracking-wider">
                    Executive Delivery Wrap-Up
                  </h4>
                </div>
                <p className="text-xs text-[#191919] dark:text-[#F2F0F7] leading-relaxed">
                  {monthlyReport.executive_summary}
                </p>
              </div>

              {/* Top Deliverables Table */}
              <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                <h4 className="font-heading text-xs font-semibold text-[#191919] dark:text-[#F2F0F7] mb-3">Top Performing Content Assets</h4>
                {monthlyReport.top_deliverables.length === 0 ? (
                  <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] py-4 text-center">No deliverables published yet for this period.</p>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {monthlyReport.top_deliverables.map((item) => (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7] truncate">{item.title}</p>
                          <p className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] capitalize">
                            {item.deliverable_type} &bull; {item.platform}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-xs">
                          {item.views_count > 0 && (
                            <span className="text-[#6B6A65] dark:text-[#A3A0B0] font-mono font-medium">{item.views_count.toLocaleString("en-IN")} views</span>
                          )}
                          {item.live_post_url ? (
                            <a
                              href={item.live_post_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#A78BFA] hover:text-[#B69BFF] font-medium inline-flex items-center gap-1 bg-[#F7F6F3] dark:bg-[#101014] px-2.5 py-1 rounded-lg border border-black/[0.08] dark:border-white/[0.08] transition-colors"
                            >
                              <span>View Live</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-[#45B88A] text-[11px] font-medium">Approved</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* ──────────────────────────────────────────────
          RAYCAST ELEVATED MODALS
      ────────────────────────────────────────────── */}

      {/* CONNECT SOCIAL ACCOUNT MODAL */}
      {showConnectModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-[#17171E] rounded-2xl border border-black/[0.08] dark:border-white/[0.1] shadow-2xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto scale-in-95 duration-150 text-[#191919] dark:text-[#F2F0F7]">
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.08] dark:border-white/[0.08] mb-5">
              <div>
                <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">Connect Social Account</h3>
                <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">Configure Meta Graph API credentials for {client?.business_name}.</p>
              </div>
              <button onClick={() => setShowConnectModal(false)} className="text-[#6B6A65] hover:text-[#191919] hover:bg-black/[0.04] dark:text-[#A3A0B0] dark:hover:text-[#F2F0F7] p-1.5 rounded-lg dark:hover:bg-white/[0.06] transition-colors cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConnectSocial} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">Platform</label>
                <select
                  value={socialPlatform}
                  onChange={(e) => setSocialPlatform(e.target.value as "instagram" | "facebook")}
                  className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] bg-[#FBFBFA] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-2.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA]"
                >
                  <option value="instagram">Instagram Professional / Business</option>
                  <option value="facebook">Facebook Page</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">Account Handle / Name</label>
                <input
                  type="text"
                  value={socialHandle}
                  onChange={(e) => setSocialHandle(e.target.value)}
                  placeholder="@hotelshauryawada"
                  className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#6B6A65]/40 dark:placeholder-[#A3A0B0]/40 bg-[#FBFBFA] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA]"
                />
              </div>

              {socialPlatform === "instagram" ? (
                <div>
                  <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">
                    Instagram Business Account ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={igBusinessId}
                    onChange={(e) => setIgBusinessId(e.target.value)}
                    placeholder="e.g. 17841400012345"
                    className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#6B6A65]/40 dark:placeholder-[#A3A0B0]/40 bg-[#FBFBFA] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] font-mono"
                  />
                  <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1">Found in your Meta App Dashboard or Graph API Explorer.</p>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">
                    Facebook Page ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={fbPageId}
                    onChange={(e) => setFbPageId(e.target.value)}
                    placeholder="e.g. 1052300012345"
                    className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#6B6A65]/40 dark:placeholder-[#A3A0B0]/40 bg-[#FBFBFA] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] font-mono"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Access Token (User or Page) *</label>
                  <button
                    type="button"
                    onClick={() => setShowTokenHelper(!showTokenHelper)}
                    className="text-[11px] text-[#2383E2] dark:text-[#A78BFA] hover:underline font-medium"
                  >
                    {showTokenHelper ? "Hide Token Helper" : "Generate 60-Day Token?"}
                  </button>
                </div>
                <textarea
                  rows={3}
                  required
                  value={socialAccessToken}
                  onChange={(e) => setSocialAccessToken(e.target.value)}
                  placeholder="Paste Meta Access Token (EAAG...)"
                  className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#6B6A65]/40 dark:placeholder-[#A3A0B0]/40 bg-[#FBFBFA] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] font-mono resize-none"
                />
              </div>

              {/* 60-Day Token Exchange Accordion */}
              {showTokenHelper && (
                <div className="p-3.5 rounded-xl bg-[#F7F6F3] dark:bg-[#20202A] border border-black/[0.08] dark:border-white/[0.08] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">
                    <Key className="w-3.5 h-3.5 text-[#2383E2] dark:text-[#A78BFA]" />
                    <span>60-Day Long-Lived Token Exchange</span>
                  </div>
                  <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
                    Meta App ID &amp; Secret are handled automatically by the server. Just paste a short-lived user token.
                  </p>
                  <input
                    type="text"
                    placeholder="Short-Lived User Token (from Graph API Explorer)"
                    value={shortToken}
                    onChange={(e) => setShortToken(e.target.value)}
                    className="w-full text-xs p-2 rounded-lg bg-white dark:bg-[#101014] text-[#191919] dark:text-[#F2F0F7] border border-black/[0.08] dark:border-white/[0.08] font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleExchangeToken}
                    disabled={exchangingToken}
                    className="w-full py-1.5 bg-[#2383E2] dark:bg-[#A78BFA] hover:bg-[#1D6FBF] dark:hover:bg-[#B69BFF] text-white dark:text-[#101014] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    {exchangingToken ? "Exchanging..." : "Exchange for 60-Day Token"}
                  </button>
                </div>
              )}

              {/* Verification Button */}
              {socialPlatform === "instagram" && (
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={handleVerifySocial}
                    disabled={verifyingToken}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2383E2] dark:text-[#A78BFA] bg-black/[0.04] hover:bg-black/[0.08] dark:bg-white/[0.04] dark:hover:bg-white/[0.08] px-3 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${verifyingToken ? "animate-spin" : ""}`} />
                    <span>Test & Verify with Meta</span>
                  </button>
                  {verifyResult && (
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-[#45B88A] flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified @{verifyResult.username}
                    </span>
                  )}
                </div>
              )}

              <div className="pt-4 border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowConnectModal(false)}
                  className="px-3.5 py-1.5 text-xs font-medium text-[#6B6A65] hover:text-[#191919] hover:bg-black/[0.04] dark:text-[#A3A0B0] dark:hover:text-[#F2F0F7] rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={connectingSocial}
                  className="px-4 py-1.5 text-xs font-semibold text-white dark:text-[#101014] bg-[#2383E2] dark:bg-[#A78BFA] hover:bg-[#1D6FBF] dark:hover:bg-[#B69BFF] rounded-xl shadow-xs cursor-pointer"
                >
                  {connectingSocial ? "Saving..." : "Save Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INVITE REVIEWER MODAL */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-[#17171E] rounded-2xl border border-black/[0.1] dark:border-white/[0.1] shadow-[0_24px_60px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] max-w-md w-full p-6 scale-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.08] dark:border-white/[0.08] mb-5">
              <div>
                <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">Invite Client Reviewer</h3>
                <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">Create a secure login for your client to review and approve content.</p>
              </div>
              <button onClick={() => setShowInviteModal(false)} className="text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleInviteReviewer} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">Reviewer Email *</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="raj@clientbrand.com"
                  className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#A3A0B0]/40 bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">Full Name (optional)</label>
                <input
                  type="text"
                  value={inviteFullName}
                  onChange={(e) => setInviteFullName(e.target.value)}
                  placeholder="Raj Mehta"
                  className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#A3A0B0]/40 bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">Temporary Password</label>
                <input
                  type="text"
                  value={invitePassword}
                  onChange={(e) => setInvitePassword(e.target.value)}
                  placeholder="Temporary password"
                  className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] placeholder-[#A3A0B0]/40 bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]"
                />
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1">Share this with your client. They will use it to log into the review portal.</p>
              </div>

              <div className="pt-3.5 border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="surface-card surface-card-hover px-3.5 py-1.5 text-xs font-medium text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="px-4 py-1.5 text-xs font-semibold text-[#101014] bg-[#A78BFA] hover:bg-[#B69BFF] rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {inviting ? "Inviting..." : "Invite Reviewer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE / EDIT CONTRACT MODAL */}
      {showContractModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150 overflow-y-auto">
          <div className="bg-white dark:bg-[#17171E] rounded-2xl border border-black/[0.1] dark:border-white/[0.1] shadow-[0_24px_60px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] max-w-xl w-full p-6 my-8 scale-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.08] dark:border-white/[0.08] mb-5">
              <div>
                <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">
                  {editingContractId ? "Edit Contract" : "Create Contract"}
                </h3>
                <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">Set the duration, platforms, and exact deliverable quantities included.</p>
              </div>
              <button onClick={() => setShowContractModal(false)} className="text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveContract} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">Contract Name</label>
                  <input
                    type="text"
                    required
                    value={contractName}
                    onChange={(e) => setContractName(e.target.value)}
                    className="w-full bg-[#F7F6F3] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] p-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">Monthly Fee (₹ INR)</label>
                  <input
                    type="number"
                    required
                    value={monthlyFee}
                    onChange={(e) => setMonthlyFee(e.target.value)}
                    className="w-full bg-[#F7F6F3] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] p-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA] shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]"
                  />
                </div>
              </div>

              {/* Duration Presets + Dates */}
              <div className="space-y-2">
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Contract Duration</label>
                <div className="flex flex-wrap gap-2">
                  {(["30", "60", "90", "custom"] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setDurationPreset(preset);
                        if (preset !== "custom") {
                          setEndDate(computeEndDate(startDate, parseInt(preset, 10)));
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        durationPreset === preset
                          ? "bg-[#A78BFA]/20 text-[#A78BFA] border-[#A78BFA]/50"
                          : "bg-[#F7F6F3] dark:bg-[#101014] text-[#6B6A65] dark:text-[#A3A0B0] border-black/[0.08] dark:border-white/[0.08] hover:text-[#F2F0F7]"
                      }`}
                    >
                      {preset === "custom" ? "Custom Dates" : `${preset} Days`}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B6A65] dark:text-[#A3A0B0] mb-1">From Date</label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => {
                        const next = e.target.value;
                        setStartDate(next);
                        if (durationPreset !== "custom") {
                          setEndDate(computeEndDate(next, parseInt(durationPreset, 10)));
                        }
                      }}
                      className="w-full bg-[#F7F6F3] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] p-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B6A65] dark:text-[#A3A0B0] mb-1">To Date</label>
                    <input
                      type="date"
                      required
                      value={endDate}
                      onChange={(e) => {
                        setDurationPreset("custom");
                        setEndDate(e.target.value);
                      }}
                      className="w-full bg-[#F7F6F3] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] p-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA]"
                    />
                  </div>
                </div>
              </div>

              {/* Platforms Multi-Select Checkboxes */}
              <div className="bg-[#F7F6F3] dark:bg-[#101014] p-3.5 rounded-xl border border-black/[0.06] dark:border-white/[0.06] space-y-2 shadow-inner">
                <span className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider block">Platforms (Select all that apply)</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: "instagram", label: "Instagram" },
                    { id: "facebook", label: "Facebook" },
                    { id: "youtube_shorts", label: "YouTube" },
                    { id: "linkedin", label: "LinkedIn" },
                  ].map((plat) => {
                    const checked = selectedPlatforms.includes(plat.id);
                    return (
                      <label
                        key={plat.id}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? "bg-[#A78BFA]/15 border-[#A78BFA]/40 text-[#191919] dark:text-[#F2F0F7]"
                            : "bg-white dark:bg-[#17171E] border-black/[0.08] dark:border-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPlatforms((prev) => Array.from(new Set([...prev, plat.id])));
                            } else {
                              setSelectedPlatforms((prev) => prev.filter((p) => p !== plat.id));
                            }
                          }}
                          className="accent-[#A78BFA] cursor-pointer"
                        />
                        <span>{plat.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Deliverable Types Multi-Select Checkboxes + Per-Type Quantity */}
              <div className="bg-[#F7F6F3] dark:bg-[#101014] p-3.5 rounded-xl border border-black/[0.06] dark:border-white/[0.06] space-y-2.5 shadow-inner">
                <span className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider block">Deliverables &amp; Monthly Quantities</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { id: "reel", label: "Reels" },
                    { id: "carousel", label: "Carousels" },
                    { id: "static_post", label: "Static Posts" },
                    { id: "story", label: "Stories" },
                    { id: "video", label: "Long-Form Videos" },
                    { id: "graphic", label: "Graphics" },
                  ].map((dt) => {
                    const cfg = selectedDeliverables[dt.id] || { enabled: false, quantity: "4" };
                    return (
                      <div
                        key={dt.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                          cfg.enabled
                            ? "bg-[#A78BFA]/10 border-[#A78BFA]/40 text-[#191919] dark:text-[#F2F0F7]"
                            : "bg-white dark:bg-[#17171E] border-black/[0.08] dark:border-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0]"
                        }`}
                      >
                        <label className="flex items-center gap-2 text-xs cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={cfg.enabled}
                            onChange={(e) =>
                              setSelectedDeliverables((prev) => ({
                                ...prev,
                                [dt.id]: { ...cfg, enabled: e.target.checked },
                              }))
                            }
                            className="accent-[#A78BFA] cursor-pointer"
                          />
                          <span>{dt.label}</span>
                        </label>
                        {cfg.enabled && (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="1"
                              value={cfg.quantity}
                              onChange={(e) =>
                                setSelectedDeliverables((prev) => ({
                                  ...prev,
                                  [dt.id]: { ...cfg, quantity: e.target.value },
                                }))
                              }
                              className="w-16 bg-[#F7F6F3] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] px-2 py-1 rounded-md border border-white/[0.12] text-right font-mono"
                            />
                            <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">/mo</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowContractModal(false)}
                  className="surface-card surface-card-hover px-3.5 py-1.5 text-xs font-medium text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingContract}
                  className="px-4 py-1.5 text-xs font-semibold text-[#101014] bg-[#A78BFA] hover:bg-[#B69BFF] rounded-xl shadow-xs cursor-pointer"
                >
                  {creatingContract
                    ? editingContractId
                      ? "Saving..."
                      : "Creating..."
                    : editingContractId
                    ? "Save Changes"
                    : "Create Contract"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CLIENT CONFIRMATION MODAL */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-[#17171E] rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] max-w-md w-full p-6 border border-black/[0.1] dark:border-white/[0.1] scale-in-95 duration-150">
            <div className="w-10 h-10 rounded-xl bg-[rgba(225,111,123,0.12)] text-[#E16F7B] flex items-center justify-center mb-3 border border-[#E16F7B]/30 shadow-inner">
              <Trash2 className="w-4 h-4" />
            </div>
            <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7] mb-1">
              Delete Client Workspace?
            </h3>
            <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mb-5 leading-relaxed">
              Are you sure you want to permanently delete <span className="font-semibold text-[#191919] dark:text-[#F2F0F7]">{client.business_name}</span>?
              This will remove all associated campaigns, deliverables, brand profiles, client reviewers, and contracts from your agency space. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                onClick={() => setShowDeleteModal(false)}
                disabled={deletingClient}
                className="surface-card surface-card-hover px-3.5 py-1.5 text-xs font-medium text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteClient}
                disabled={deletingClient}
                className="px-4 py-1.5 text-xs font-semibold bg-[#E16F7B] hover:bg-[#E16F7B]/90 text-white rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-150 shadow-[0_1px_8px_rgba(225,111,123,0.3)] disabled:opacity-50 cursor-pointer"
              >
                {deletingClient ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD TASTE RULE MODAL */}
      {showAddTasteModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-[#17171E] rounded-2xl border border-black/[0.1] dark:border-white/[0.1] shadow-[0_24px_60px_rgba(0,0,0,0.8)] max-w-lg w-full p-6 scale-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.08] dark:border-white/[0.08] mb-4">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-[#A78BFA]" />
                <h3 className="font-heading text-sm font-semibold text-[#191919] dark:text-[#F2F0F7]">Add Brand Taste Rule</h3>
              </div>
              <button
                onClick={() => setShowAddTasteModal(false)}
                className="text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddTasteRule} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">
                  Category
                </label>
                <select
                  value={newTasteCategory}
                  onChange={(e) => setNewTasteCategory(e.target.value as any)}
                  className="w-full bg-[#F7F6F3] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] p-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA]"
                >
                  <option value="dont">Don&apos;t (Forbidden style, trope, or pace)</option>
                  <option value="do">Do (Required creative aesthetic or element)</option>
                  <option value="style">Style (Visual framing, typography, or grade)</option>
                  <option value="pacing">Pacing (Word pacing, cut speed, tempo)</option>
                  <option value="tone">Tone (Emotional delivery, vocabulary)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">
                  Actionable Rule *
                </label>
                <textarea
                  required
                  rows={2}
                  value={newTasteRule}
                  onChange={(e) => setNewTasteRule(e.target.value)}
                  placeholder="e.g. Never use robotic intro hooks like 'In today's fast-paced world...'"
                  className="w-full bg-[#F7F6F3] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] p-3 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1.5">
                  Reason / Creative Context (Optional)
                </label>
                <input
                  type="text"
                  value={newTasteReason}
                  onChange={(e) => setNewTasteReason(e.target.value)}
                  placeholder="e.g. Client founders hate generic corporate tropes and prefer conversational cold hooks"
                  className="w-full bg-[#F7F6F3] dark:bg-[#101014] text-xs text-[#191919] dark:text-[#F2F0F7] p-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-[#A78BFA]"
                />
              </div>

              <div className="pt-3 border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddTasteModal(false)}
                  className="surface-card surface-card-hover px-3.5 py-1.5 text-xs font-medium text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#F2F0F7] rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTasteRule || !newTasteRule.trim()}
                  className="px-4 py-1.5 text-xs font-semibold text-[#101014] bg-[#A78BFA] hover:bg-[#B69BFF] rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {savingTasteRule ? "Saving..." : "Add to Taste Memory"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

export default function ClientWorkspacePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-[#6B6A65] dark:text-[#A3A0B0]">Opening client workspace...</div>}>
      <ClientWorkspaceContent />
    </Suspense>
  );
}
