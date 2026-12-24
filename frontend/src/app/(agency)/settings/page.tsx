"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Settings,
  Building2,
  Cpu,
  ShieldAlert,
  Webhook,
  CheckCircle2,
  Save,
  Globe,
  Clock,
  DollarSign,
  AlertCircle,
  Key,
  Trash2,
  HardDrive,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { agencyApi, authApi, integrationsApi } from "@/lib/api";

export default function SettingsPage() {
  const router = useRouter();
  const { token, currentRole, isOwnerOrManager, agencies, activeAgencyId, refreshAgencies, logout } = useAuth();
  const currentAgency = agencies.find((a) => a.agency_id === activeAgencyId) || agencies[0];
  const effectiveAgencyId = activeAgencyId || currentAgency?.agency_id;

  const [agencyName, setAgencyName] = useState(currentAgency?.agency_name || "Breiva Workspace");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [logoUrl, setLogoUrl] = useState("");
  const [brandColor, setBrandColor] = useState("#7C3AED");
  const [storageInfo, setStorageInfo] = useState<{ used_bytes: number; quota_bytes: number; file_count: number; used_percent: number } | null>(null);
  const [currency, setCurrency] = useState("INR (₹)");
  const [primaryModel, setPrimaryModel] = useState("nvidia/nemotron-3.5-super-vl-120b-a12b");
  const [settingsTab, setSettingsTab] = useState<"general" | "integrations" | "danger">("general");
  const [strictBrandEnforcement, setStrictBrandEnforcement] = useState(true);
  const [autoFlagTaboos, setAutoFlagTaboos] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showDeleteAgencyModal, setShowDeleteAgencyModal] = useState(false);
  const [confirmAgencyName, setConfirmAgencyName] = useState("");
  const [deletingAgency, setDeletingAgency] = useState(false);
  const [deleteAgencyError, setDeleteAgencyError] = useState<string | null>(null);
  const [driveStatus, setDriveStatus] = useState<{
    connected: boolean;
    configured: boolean;
    account_email?: string | null;
    account_name?: string | null;
  } | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !effectiveAgencyId) return;
    agencyApi
      .get(effectiveAgencyId, token)
      .then((detail) => {
        setAgencyName(detail.name);
        setTimezone(detail.timezone || "Asia/Kolkata");
        setLogoUrl(detail.logo_url || "");
        setBrandColor(detail.brand_color || "#7C3AED");
      })
      .catch(() => {});
    agencyApi
      .getStorage(effectiveAgencyId, token)
      .then((s) => setStorageInfo(s))
      .catch(() => {});
    integrationsApi
      .googleDriveStatus(effectiveAgencyId, token)
      .then((st) => setDriveStatus(st))
      .catch(() => {});

    // Handle Google Drive OAuth redirect callback
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state") || "";
    if (code && state.startsWith("gdrive:")) {
      const redirectUri = `${window.location.origin}/settings`;
      setDriveBusy(true);
      setDriveError(null);
      integrationsApi
        .googleDriveCallback(effectiveAgencyId, { code, redirect_uri: redirectUri }, token)
        .then((st) => {
          setDriveStatus(st);
          window.history.replaceState({}, "", window.location.pathname);
        })
        .catch((err: any) => {
          setDriveError(err.message || "Failed to connect Google Drive");
          window.history.replaceState({}, "", window.location.pathname);
        })
        .finally(() => setDriveBusy(false));
    }
  }, [token, effectiveAgencyId]);

  // RBAC guard
  if (!isOwnerOrManager) {
    return (
      <div className="min-h-screen bg-[#FBFBFA] dark:bg-[#101014] text-[#191919] dark:text-[#F2F0F7] flex items-center justify-center p-6">
        <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-8 max-w-md w-full text-center space-y-4 shadow-sm bg-white dark:bg-[#17171E]">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="font-heading font-bold text-base">Restricted Settings Area</h2>
          <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] leading-relaxed">
            Workspace configuration, API keys, and model parameters are restricted to Agency Owners and Production Managers.
          </p>
          <div className="pt-2">
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shadow-xs"
            >
              Return to My Workspace
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !effectiveAgencyId) return;
    setSaving(true);
    setSaveError(null);
    try {
      await agencyApi.update(
        effectiveAgencyId,
        {
          name: agencyName.trim(),
          timezone,
          logo_url: logoUrl.trim() || null,
          brand_color: brandColor.trim() || null,
        },
        token
      );
      if (refreshAgencies) await refreshAgencies();
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Failed to save workspace settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBFBFA] dark:bg-[#101014] text-[#191919] dark:text-[#F2F0F7] p-6 lg:p-8 space-y-8 max-w-5xl">
      {/* ── Top Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/[0.08] dark:border-white/[0.08] pb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-purple-600 dark:text-[#A78BFA] bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded">
              Administration
            </span>
            <span className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">•</span>
            <span className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] font-mono">Global Configuration</span>
          </div>
          <h1 className="text-2xl font-heading font-bold tracking-tight text-[#191919] dark:text-[#F2F0F7] flex items-center gap-2.5">
            <Settings className="w-6 h-6 text-purple-600 dark:text-[#A78BFA]" />
            <span>Workspace Settings</span>
          </h1>
          <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-1">
            Configure agency details, AI pipeline default models, Mind brand compliance, and integration keys.
          </p>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shadow-xs disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? "Saving..." : "Save Settings"}</span>
        </button>
      </div>

      {savedSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-semibold flex items-center gap-2 toast-enter">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Workspace settings saved successfully!</span>
        </div>
      )}

      {saveError && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-2 toast-enter">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Settings navigation tabs */}
      <div className="flex items-center gap-1.5 border-b border-black/[0.08] dark:border-white/[0.08] pb-3">
        {[
          { id: "general" as const, label: "General" },
          { id: "integrations" as const, label: "Integrations" },
          { id: "danger" as const, label: "Danger Zone" },
        ].map((tab) => {
          const active = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSettingsTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? tab.id === "danger"
                    ? "bg-rose-600 text-white shadow-xs"
                    : "bg-[#191919] text-white dark:bg-[#F2F0F7] dark:text-[#101014] shadow-xs"
                  : "text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ── Section 1: General Workspace Profile ── */}
      {settingsTab === "general" && (
      <>
      <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-6 shadow-xs bg-white dark:bg-[#17171E] space-y-4">
        <div className="border-b border-black/[0.06] dark:border-white/[0.06] pb-3 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-purple-600 dark:text-[#A78BFA]" />
          <h3 className="font-heading font-bold text-sm text-[#191919] dark:text-[#F2F0F7]">
            Agency Identity &amp; Region
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1">
              Agency Business Name
            </label>
            <input
              type="text"
              value={agencyName}
              onChange={(e) => setAgencyName(e.target.value)}
              className="w-full h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014] px-3 text-xs text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-purple-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1">
              Primary Currency
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014] px-3 text-xs text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-purple-500"
            >
              <option value="USD ($)">USD ($)</option>
              <option value="EUR (€)">EUR (€)</option>
              <option value="GBP (£)">GBP (£)</option>
              <option value="INR (₹)">INR (₹)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1">
              Default Operational Timezone
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014] px-3 text-xs text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-purple-500"
            >
              <option value="UTC">UTC (Universal Coordinated Time)</option>
              <option value="America/New_York">Eastern Time (America/New_York)</option>
              <option value="America/Los_Angeles">Pacific Time (America/Los_Angeles)</option>
              <option value="Europe/London">Greenwich / BST (Europe/London)</option>
              <option value="Asia/Kolkata">IST (Asia/Kolkata)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1">
              Tenant Isolation Mode
            </label>
            <div className="h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] px-3 flex items-center text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
              Strict Multi-Tenant Row Security (Active)
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1">
              White-Label Logo URL (Client Portal)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="url"
                placeholder="https://youragency.com/logo.png"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                className="w-full h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014] px-3 text-xs text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-purple-500"
              />
              {logoUrl.trim() && (
                <img
                  src={logoUrl.trim()}
                  alt="Agency logo preview"
                  className="w-9 h-9 rounded-xl object-contain border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#101014] shrink-0 p-1"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1">
              Client Portal Accent Color
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={brandColor || "#7C3AED"}
                onChange={(e) => setBrandColor(e.target.value)}
                className="w-10 h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-transparent p-0.5 cursor-pointer shrink-0"
              />
              <input
                type="text"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                placeholder="#7C3AED"
                className="w-full h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014] px-3 text-xs font-mono text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-purple-500"
              />
            </div>
          </div>
        </div>

        {storageInfo && (
          <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase text-[11px]">
                Media Storage Usage ({storageInfo.file_count} files)
              </span>
              <span className="font-mono font-semibold text-[#191919] dark:text-[#F2F0F7]">
                {(storageInfo.used_bytes / (1024 * 1024)).toFixed(1)} MB / {(storageInfo.quota_bytes / (1024 * 1024 * 1024)).toFixed(0)} GB ({storageInfo.used_percent}%)
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.06] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  storageInfo.used_percent >= 80 ? "bg-rose-500" : "bg-purple-600"
                }`}
                style={{ width: `${Math.max(2, storageInfo.used_percent)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* ── Section 2: AI Pipeline & Intelligence Defaults ── */}
      <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-6 shadow-xs bg-white dark:bg-[#17171E] space-y-4">
        <div className="border-b border-black/[0.06] dark:border-white/[0.06] pb-3 flex items-center gap-2">
          <Cpu className="w-4 h-4 text-purple-600 dark:text-[#A78BFA]" />
          <h3 className="font-heading font-bold text-sm text-[#191919] dark:text-[#F2F0F7]">
            AI Pipeline &amp; Creative Mode
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1">
              Creative Intelligence Preset
            </label>
            <select
              value={primaryModel}
              onChange={(e) => setPrimaryModel(e.target.value)}
              className="w-full h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014] px-3 text-xs text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-purple-500"
            >
              <option value="claude-3-5-sonnet">Balanced Strategy &amp; Direction (Recommended)</option>
              <option value="gpt-4o">High-Speed Campaign Drafting</option>
              <option value="gemini-1-5-pro">Deep Research &amp; Long-Context</option>
              <option value="nvidia-nemotron">Precision Brand Compliance</option>
            </select>
            <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1">
              Applied automatically across Campaign Studio and Viral Scriptwriter.
            </p>
          </div>

          <div>
            <label className="block text-[11px] font-mono font-medium text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider mb-1">
              Deterministic Output Filtering
            </label>
            <div className="h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] px-3 flex items-center text-xs text-purple-600 dark:text-[#A78BFA] font-medium">
              Zero-Markdown-Clutter Active (No asterisks/emojis)
            </div>
            <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1">
              Guarantees executive presentation formatting across all client deliverables.
            </p>
          </div>
        </div>
      </div>

      {/* ── Section 3: Brand Safety & Mind Guardrails ── */}
      <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-6 shadow-xs bg-white dark:bg-[#17171E] space-y-4">
        <div className="border-b border-black/[0.06] dark:border-white/[0.06] pb-3 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-purple-600 dark:text-[#A78BFA]" />
          <h3 className="font-heading font-bold text-sm text-[#191919] dark:text-[#F2F0F7]">
            Mind Memory &amp; Brand Compliance Guardrails
          </h3>
        </div>

        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between p-3 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014]">
            <div>
              <p className="font-semibold text-[#191919] dark:text-[#F2F0F7]">
                Deterministic Negative Taboo Pre-Check
              </p>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                Automatically rejects generated copy containing prohibited legal phrases or forbidden claims before client review.
              </p>
            </div>
            <button
              onClick={() => setStrictBrandEnforcement(!strictBrandEnforcement)}
              className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                strictBrandEnforcement ? "bg-purple-600" : "bg-black/[0.2] dark:bg-white/[0.2]"
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                  strictBrandEnforcement ? "left-4.5" : "left-0.5"
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014]">
            <div>
              <p className="font-semibold text-[#191919] dark:text-[#F2F0F7]">
                Proactive Flagging on Task Submission
              </p>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                Alerts video editors and copywriters in real-time when submitting assets with unverified facts.
              </p>
            </div>
            <button
              onClick={() => setAutoFlagTaboos(!autoFlagTaboos)}
              className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                autoFlagTaboos ? "bg-purple-600" : "bg-black/[0.2] dark:bg-white/[0.2]"
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                  autoFlagTaboos ? "left-4.5" : "left-0.5"
                }`}
              />
            </button>
          </div>
        </div>
      </div>
      </>
      )}

      {/* ── Section 3.5: Connected Integrations (Google Drive) ── */}
      {settingsTab === "integrations" && (
      <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-6 shadow-xs bg-white dark:bg-[#17171E] space-y-4">
        <div className="border-b border-black/[0.06] dark:border-white/[0.06] pb-3 flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-purple-600 dark:text-[#A78BFA]" />
          <h3 className="font-heading font-bold text-sm text-[#191919] dark:text-[#F2F0F7]">
            Connected Integrations
          </h3>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#191919] dark:text-[#F2F0F7]">Google Drive</span>
              {driveStatus?.connected ? (
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-[#45B88A] border border-emerald-500/30">
                  Connected
                </span>
              ) : (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.06] text-[#6B6A65] dark:text-[#A3A0B0]">
                  Not connected
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
              {driveStatus?.connected
                ? `Connected as ${driveStatus.account_email || driveStatus.account_name || "Google Account"}. Browse folders & import Reels, carousels, and covers directly into Backblaze B2.`
                : "Connect your agency Google Drive to browse folders and import private files directly into deliverables & Reel covers."}
            </p>
            {driveStatus && !driveStatus.configured && (
              <p className="text-[11px] text-amber-600 dark:text-[#E5AA58]">
                Server env missing <code>GOOGLE_CLIENT_ID</code> / <code>GOOGLE_CLIENT_SECRET</code>.
              </p>
            )}
            {driveError && (
              <p className="text-[11px] text-rose-500">{driveError}</p>
            )}
          </div>

          <div className="shrink-0">
            {driveStatus?.connected ? (
              <button
                type="button"
                disabled={driveBusy}
                onClick={async () => {
                  if (!token || !effectiveAgencyId) return;
                  setDriveBusy(true);
                  setDriveError(null);
                  try {
                    const st = await integrationsApi.disconnectGoogleDrive(effectiveAgencyId, token);
                    setDriveStatus(st);
                  } catch (err: any) {
                    setDriveError(err.message || "Failed to disconnect Google Drive");
                  } finally {
                    setDriveBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {driveBusy ? "Disconnecting..." : "Disconnect"}
              </button>
            ) : (
              <button
                type="button"
                disabled={driveBusy}
                onClick={async () => {
                  if (!token || !effectiveAgencyId) return;
                  setDriveBusy(true);
                  setDriveError(null);
                  try {
                    const redirectUri = `${window.location.origin}/settings`;
                    const { auth_url } = await integrationsApi.googleDriveAuthUrl(
                      effectiveAgencyId,
                      redirectUri,
                      token
                    );
                    window.location.href = auth_url;
                  } catch (err: any) {
                    setDriveError(err.message || "Could not start Google Drive OAuth");
                    setDriveBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {driveBusy ? "Connecting..." : "Connect Google Drive"}
              </button>
            )}
          </div>
        </div>
      </div>
      )}

      {/* ── Section 4: Danger Zone (Account Deletion) ── */}
      {settingsTab === "danger" && (
      <div className="surface-card rounded-2xl border border-rose-500/30 p-6 shadow-xs bg-white dark:bg-[#17171E] space-y-4">
        <div className="border-b border-rose-500/20 pb-3 flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-rose-500" />
          <h3 className="font-heading font-bold text-sm text-rose-600 dark:text-rose-400">
            Danger Zone
          </h3>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">
              Delete Your Account
            </p>
            <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
              Permanently deactivate your user account and revoke all workspace memberships. This cannot be undone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeletePassword("");
              setDeleteError(null);
              setShowDeleteModal(true);
            }}
            className="px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold btn-press cursor-pointer shrink-0"
          >
            Delete Account
          </button>
        </div>

        {currentRole === "owner" && currentAgency && (
          <div className="pt-4 border-t border-rose-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">
                Delete Agency Workspace
              </p>
              <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                Permanently delete <strong>{currentAgency.agency_name}</strong> and all clients, contracts, campaigns, and tasks inside it. This cannot be undone.
              </p>
            </div>
          <button
            type="button"
            onClick={() => {
              setConfirmAgencyName("");
              setDeleteAgencyError(null);
              setShowDeleteAgencyModal(true);
            }}
            className="px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold btn-press cursor-pointer shrink-0"
          >
            Delete Workspace
          </button>
        </div>
        )}
      </div>
      )}

      {showDeleteAgencyModal && currentAgency && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-white dark:bg-[#17171E] p-6 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h4 className="font-heading font-bold text-sm text-rose-600 dark:text-rose-400">
                Delete Agency Workspace
              </h4>
              <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
                Type <strong className="text-[#191919] dark:text-[#F2F0F7]">{currentAgency.agency_name}</strong> below to permanently delete this workspace and all its data.
              </p>
            </div>
            {deleteAgencyError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
                {deleteAgencyError}
              </div>
            )}
            <input
              type="text"
              value={confirmAgencyName}
              onChange={(e) => setConfirmAgencyName(e.target.value)}
              placeholder={currentAgency.agency_name}
              className="w-full px-3 py-2 rounded-xl text-xs bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.1] dark:border-white/[0.1] text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteAgencyModal(false)}
                disabled={deletingAgency}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAgency || confirmAgencyName.trim() !== currentAgency.agency_name.trim()}
                onClick={async () => {
                  if (!token || !effectiveAgencyId) return;
                  setDeletingAgency(true);
                  setDeleteAgencyError(null);
                  try {
                    await agencyApi.delete(effectiveAgencyId, token);
                    localStorage.removeItem("agencyos_active_agency");
                    await refreshAgencies();
                    setShowDeleteAgencyModal(false);
                    router.push("/dashboard");
                  } catch (err: unknown) {
                    setDeleteAgencyError(err instanceof Error ? err.message : "Failed to delete workspace.");
                  } finally {
                    setDeletingAgency(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold btn-press disabled:opacity-50 cursor-pointer"
              >
                {deletingAgency ? "Deleting..." : "Permanently Delete Workspace"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="surface-card bg-white dark:bg-[#17171E] border border-rose-500/30 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl toast-enter">
            <h3 className="text-base font-heading font-bold text-rose-600 dark:text-rose-400">
              Confirm Account Deletion
            </h3>
            <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] leading-relaxed">
              Enter your current password to permanently delete your account and revoke access.
            </p>
            {deleteError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs">
                {deleteError}
              </div>
            )}
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FBFBFA] dark:bg-[#101014] px-3 text-xs text-[#191919] dark:text-[#F2F0F7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-rose-500"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.05] dark:hover:bg-white/[0.05] btn-press cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccount || !deletePassword}
                onClick={async () => {
                  if (!token) return;
                  setDeletingAccount(true);
                  setDeleteError(null);
                  try {
                    await authApi.deleteAccount(deletePassword, token);
                    logout();
                    router.push("/");
                  } catch (err: unknown) {
                    setDeleteError(err instanceof Error ? err.message : "Failed to delete account.");
                  } finally {
                    setDeletingAccount(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold btn-press disabled:opacity-50 cursor-pointer"
              >
                {deletingAccount ? "Deleting..." : "Permanently Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
