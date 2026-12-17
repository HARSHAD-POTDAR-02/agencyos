"use client";

import React, { useState } from "react";
import { CampaignBlueprintPayload } from "./types";
import {
  Cpu,
  Calendar,
  Layers,
  Sparkles,
  PieChart,
  Users,
  Target,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Compass,
  Edit3,
  Check,
  X,
} from "lucide-react";

interface BlueprintPanelProps {
  payload: CampaignBlueprintPayload & Record<string, any>;
  onReviseBlueprint?: (updatedPayload: Record<string, any>, summary: string) => Promise<void>;
}

export function BlueprintPanel({ payload, onReviseBlueprint }: BlueprintPanelProps) {
  const [editingPositioning, setEditingPositioning] = useState(false);
  const [positioningDraft, setPositioningDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const stages = (payload.narrative_stages && payload.narrative_stages.length > 0)
    ? payload.narrative_stages
    : (payload.stages || []);
  const formatRatios = payload.format_mix_ratios || payload.target_format_mix || {};
  const slogan = payload.master_slogan || payload.slogan || "";
  const positioning = payload.campaign_positioning || "";
  const objective = payload.primary_objective || "";
  const primaryAudience = payload.primary_audience || payload.target_audience_definition || "";
  const secondaryAudiences: string[] = Array.isArray(payload.secondary_audiences) ? payload.secondary_audiences : [];
  const pillars: any[] = Array.isArray(payload.messaging_pillars) ? payload.messaging_pillars : [];
  const angles: any[] = Array.isArray(payload.strategic_angles) ? payload.strategic_angles : [];
  const slots: any[] = Array.isArray(payload.deliverable_slots) ? payload.deliverable_slots : [];
  const territories: any[] = Array.isArray(payload.creative_territories?.territories)
    ? payload.creative_territories.territories
    : [];
  const selectedIds = new Set<string>(payload.selected_territory_ids || []);
  const rejectedMap = new Map<string, string>(
    (payload.rejected_territories || []).map((r: any) => [String(r.territory_id || ""), String(r.reason || "")])
  );
  const strategicQa = payload.strategic_qa_evaluation || null;

  return (
    <div className="space-y-6">
      {/* ── Campaign Master Theme, Objective & Positioning ── */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-[#30303D] shadow-sm space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 border border-violet-200 dark:bg-[#A78BFA]/10 dark:text-[#A78BFA] dark:border-[#A78BFA]/20 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-base text-[#191919] dark:text-[#F2F0F7]">
                  {payload.campaign_theme || "Strategic Campaign Blueprint"}
                </h3>
                {payload.blueprint_version && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-violet-100 text-violet-800 border border-violet-200 dark:bg-[#A78BFA]/15 dark:text-[#A78BFA] dark:border-[#A78BFA]/30">
                    Blueprint v{payload.blueprint_version}
                  </span>
                )}
              </div>
              {objective && (
                <p className="text-[11px] text-emerald-700 dark:text-[#45B88A] font-medium mt-0.5">
                  Objective: {objective}
                </p>
              )}
              {slogan && slogan !== positioning && (
                <p className="text-xs italic text-violet-700 dark:text-[#A78BFA] font-medium mt-1">
                  &ldquo;{slogan}&rdquo;
                </p>
              )}
            </div>
          </div>
        </div>

        {positioning && (
          <div className="p-3.5 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#5A5852] dark:text-[#A3A0B0] font-semibold">
                Strategic Positioning &amp; Moat
              </span>
              {onReviseBlueprint && !editingPositioning && (
                <button
                  type="button"
                  onClick={() => {
                    setPositioningDraft(positioning);
                    setEditingPositioning(true);
                  }}
                  className="text-[10px] font-mono text-violet-700 dark:text-[#A78BFA] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
              )}
            </div>
            {editingPositioning ? (
              <div className="space-y-2 pt-1">
                <textarea
                  rows={3}
                  value={positioningDraft}
                  onChange={(e) => setPositioningDraft(e.target.value)}
                  className="w-full text-xs text-[#191919] dark:text-[#F2F0F7] bg-white dark:bg-[#17171E] p-2.5 rounded-lg border border-violet-400 dark:border-[#A78BFA] focus:outline-none"
                />
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditingPositioning(false)}
                    className="px-2.5 py-1 text-[11px] rounded-lg border border-black/[0.1] dark:border-white/[0.1] text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" /> Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving || !positioningDraft.trim()}
                    onClick={async () => {
                      if (!onReviseBlueprint) return;
                      setSaving(true);
                      try {
                        await onReviseBlueprint(
                          { ...payload, campaign_positioning: positioningDraft.trim() },
                          "Updated strategic positioning inline"
                        );
                        setEditingPositioning(false);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-violet-600 text-white flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3 h-3" /> {saving ? "Saving..." : "Save"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#191919] dark:text-[#F2F0F7] leading-relaxed">{positioning}</p>
            )}
          </div>
        )}

        {payload.direction_rationale && (
          <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014]/70 border border-black/[0.06] dark:border-white/[0.06] space-y-1">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#5A5852] dark:text-[#A3A0B0] block font-semibold">
              Direction Rationale
            </span>
            <p className="text-xs text-[#37352F] dark:text-[#C8C5D4] leading-relaxed">{payload.direction_rationale}</p>
          </div>
        )}
      </div>

      {/* ── Target Audience ── */}
      {(primaryAudience || secondaryAudiences.length > 0) && (
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-[#30303D] space-y-2.5">
          <h4 className="text-xs uppercase font-bold tracking-wider text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-violet-600 dark:text-[#A78BFA]" />
            <span>Target Audience &amp; Buyer Triggers</span>
          </h4>
          {primaryAudience && (
            <p className="text-xs text-[#191919] dark:text-[#F2F0F7] leading-relaxed bg-[#F7F6F3] dark:bg-[#101014] p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06]">
              {primaryAudience}
            </p>
          )}
          {secondaryAudiences.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {secondaryAudiences.map((aud, i) => (
                <span key={i} className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#EFEFED] text-[#37352F] border border-black/[0.08] dark:bg-white/[0.05] dark:text-[#C8C5D4] dark:border-white/[0.08]">
                  {aud}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Creative Territories Evaluated ── */}
      {territories.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs uppercase font-bold tracking-wider text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1.5 px-1">
            <Compass className="w-4 h-4 text-violet-600 dark:text-[#A78BFA]" />
            <span>Creative Territories Explored ({territories.length})</span>
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {territories.map((t: any, idx: number) => {
              const tid = String(t.territory_id || `T${idx + 1}`);
              const isRejected = rejectedMap.has(tid);
              const isSelected = selectedIds.has(tid);
              return (
                <div
                  key={tid}
                  className={`p-3.5 rounded-xl border space-y-2 text-xs ${
                    isRejected
                      ? "bg-[#F7F6F3] dark:bg-[#17171E]/60 border-rose-300 dark:border-rose-500/25 opacity-85"
                      : isSelected
                      ? "bg-white dark:bg-[#17171E] border-emerald-400 dark:border-[#45B88A]/40"
                      : "bg-white dark:bg-[#17171E] border-black/[0.08] dark:border-[#30303D]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 dark:bg-white/[0.06] dark:text-[#A78BFA]">
                      {tid}
                    </span>
                    {isSelected && (
                      <span className="text-[10px] font-mono text-emerald-700 dark:text-[#45B88A] flex items-center gap-1 font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> Selected
                      </span>
                    )}
                    {isRejected && (
                      <span className="text-[10px] font-mono text-rose-700 dark:text-rose-400 flex items-center gap-1 font-semibold">
                        <XCircle className="w-3 h-3" /> Rejected
                      </span>
                    )}
                    {!isRejected && !isSelected && onReviseBlueprint && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          setSaving(true);
                          try {
                            await onReviseBlueprint(
                              { ...payload, selected_territory_ids: [tid] },
                              `Switched selected creative territory to ${tid}`
                            );
                          } finally {
                            setSaving(false);
                          }
                        }}
                        className="text-[10px] font-mono text-violet-700 dark:text-[#A78BFA] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Select
                      </button>
                    )}
                  </div>
                  <p className="font-bold text-[#191919] dark:text-[#F2F0F7]">{t.name}</p>
                  {t.core_campaign_idea && (
                    <p className="text-[11px] text-[#37352F] dark:text-[#A3A0B0] leading-relaxed">{t.core_campaign_idea}</p>
                  )}
                  {isRejected && rejectedMap.get(tid) && (
                    <p className="text-[10px] text-rose-800 bg-rose-50 border-rose-200 dark:text-rose-300/90 dark:bg-rose-500/10 p-2 rounded-lg border dark:border-rose-500/20">
                      {rejectedMap.get(tid)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Messaging Pillars & Strategic Angles ── */}
      {(pillars.length > 0 || angles.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {pillars.length > 0 && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-[#30303D] space-y-3">
              <h4 className="text-xs uppercase font-bold tracking-wider text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-violet-600 dark:text-[#A78BFA]" />
                <span>Messaging Pillars ({pillars.length})</span>
              </h4>
              <div className="space-y-2.5">
                {pillars.map((p: any, i: number) => (
                  <div key={i} className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06] space-y-1 text-xs">
                    <div className="font-semibold text-[#191919] dark:text-[#F2F0F7]">{p.pillar_name}</div>
                    <p className="text-[11px] text-[#37352F] dark:text-[#A3A0B0]">{p.core_message}</p>
                    {p.primary_call_to_action && (
                      <div className="text-[10px] font-mono text-emerald-700 dark:text-[#45B88A] font-semibold">CTA: {p.primary_call_to_action}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {angles.length > 0 && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-[#30303D] space-y-3">
              <h4 className="text-xs uppercase font-bold tracking-wider text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1.5">
                <Target className="w-4 h-4 text-violet-600 dark:text-[#A78BFA]" />
                <span>Strategic Angles ({angles.length})</span>
              </h4>
              <div className="space-y-2.5">
                {angles.map((a: any, i: number) => (
                  <div key={i} className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06] space-y-1 text-xs">
                    <div className="font-semibold text-[#191919] dark:text-[#F2F0F7]">{a.angle_name}</div>
                    {a.target_audience_segment && (
                      <div className="text-[10px] font-mono text-violet-700 dark:text-[#A78BFA] font-semibold">{a.target_audience_segment}</div>
                    )}
                    <p className="text-[11px] text-[#37352F] dark:text-[#A3A0B0]">{a.rationale}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Planned Deliverable Matrix (Slots) ── */}
      {slots.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs uppercase font-bold tracking-wider text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1.5 px-1">
            <Sparkles className="w-4 h-4 text-violet-600 dark:text-[#A78BFA]" />
            <span>Planned Deliverable Matrix ({slots.length} Slots)</span>
          </h4>
          <div className="space-y-2.5">
            {slots.map((s: any, i: number) => (
              <div key={i} className="p-3.5 rounded-xl border border-black/[0.08] dark:border-[#30303D] bg-white dark:bg-[#17171E] space-y-2 text-xs shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-violet-100 text-violet-800 border border-violet-200 dark:bg-[#A78BFA]/15 dark:text-[#A78BFA] dark:border-[#A78BFA]/30">
                      Day {s.planned_day || i + 1}
                    </span>
                    <span className="font-bold text-[#191919] dark:text-[#F2F0F7] uppercase text-[11px]">
                      {s.deliverable_type} • {s.target_platform}
                    </span>
                    <span className="text-[11px] text-violet-700 dark:text-[#A78BFA] font-semibold">
                      — {s.strategic_angle_ref}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {s.funnel_stage && (
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-[#EFEFED] text-[#37352F] border border-black/[0.1] dark:bg-white/[0.06] dark:text-[#E2DFF0] dark:border-white/[0.12]">
                        {String(s.funnel_stage).replace(/_/g, " ")}
                      </span>
                    )}
                    {s.hook_category && (
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                        {String(s.hook_category).replace(/_/g, " ")}
                      </span>
                    )}
                  </div>
                </div>
                {s.core_message && (
                  <p className="text-[11px] text-[#191919] dark:text-[#E2DFF0] leading-relaxed">{s.core_message}</p>
                )}
                {s.target_persona && (
                  <div className="text-[10px] font-mono text-[#5A5852] dark:text-[#A3A0B0]">
                    Persona: {s.target_persona}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Strategic QA Evaluation ── */}
      {strategicQa && (
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-[#30303D] space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <h4 className="text-xs uppercase font-bold tracking-wider text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-[#45B88A]" />
              <span>Strategic QA Pre-Flight Check</span>
            </h4>
            <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-[#45B88A]/15 dark:text-[#45B88A] dark:border-[#45B88A]/30">
              {Math.round((strategicQa.compliance_score || 0) * 100)}% • {strategicQa.is_approved_for_human_review ? "Passed" : "Needs Review"}
            </span>
          </div>
          {Array.isArray(strategicQa.hard_gates) && strategicQa.hard_gates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {strategicQa.hard_gates.map((g: any, i: number) => (
                <span
                  key={i}
                  className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded border ${
                    g.passed
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#45B88A]/10 dark:text-[#45B88A] dark:border-[#45B88A]/25"
                      : "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30"
                  }`}
                >
                  {g.passed ? "✓" : "✗"} {g.gate_name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Multi-Stage Narrative Arc ── */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-xs uppercase font-bold tracking-wider text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-violet-600 dark:text-[#A78BFA]" />
            <span>Sprint Narrative Pacing &amp; Stages ({stages.length} Phases)</span>
          </h4>
          <span className="text-[11px] font-mono text-[#5A5852] dark:text-[#A3A0B0]">Pacing Breakdown</span>
        </div>

        <div className="space-y-3">
          {stages.map((stage, idx) => {
            const daysLabel = stage.days_range || stage.day_range || `Phase ${idx + 1}`;
            const messageText = stage.core_message || stage.objective || "";
            const deliverables = stage.deliverable_focus || stage.key_formats || [];

            return (
              <div
                key={idx}
                className="p-4 rounded-xl border border-black/[0.08] dark:border-[#30303D] bg-white dark:bg-[#17171E] shadow-sm space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-violet-100 text-violet-800 border border-violet-200 dark:bg-[#A78BFA]/20 dark:text-[#A78BFA] font-bold text-xs flex items-center justify-center dark:border-[#A78BFA]/30">
                      {idx + 1}
                    </span>
                    <span className="font-bold text-sm text-[#191919] dark:text-[#F2F0F7]">
                      {stage.stage_name}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-[#F7F6F3] text-[#37352F] border border-black/[0.08] dark:bg-[#20202A] dark:text-[#F2F0F7] dark:border-[#30303D]">
                    {daysLabel}
                  </span>
                </div>

                {messageText && (
                  <p className="text-xs text-[#37352F] dark:text-[#C8C5D4] leading-relaxed bg-[#F7F6F3] dark:bg-[#20202A] p-2.5 rounded-lg border border-black/[0.06] dark:border-[#30303D]/60">
                    {messageText}
                  </p>
                )}

                {deliverables.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] uppercase font-bold text-[#5A5852] dark:text-[#A3A0B0] mr-1">
                      Deliverables:
                    </span>
                    {deliverables.map((focus, i) => (
                      <span
                        key={i}
                        className="text-[10px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 border border-violet-200 dark:bg-[#A78BFA]/10 dark:text-[#A78BFA] dark:border-[#A78BFA]/20 font-medium"
                      >
                        {focus}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Planned Deliverable Format Mix (Derived from Deliverable Slots) ── */}
      {(() => {
        const slotCounts: Record<string, number> = {};
        for (const s of slots) {
          const fmt = String(s.deliverable_type || "deliverable").toLowerCase();
          slotCounts[fmt] = (slotCounts[fmt] || 0) + 1;
        }
        const effectiveRatios = slots.length > 0 ? slotCounts : formatRatios;
        if (Object.keys(effectiveRatios).length === 0) return null;

        const totalDeliverables = Object.values(effectiveRatios).reduce(
          (acc, v) => acc + (typeof v === "number" ? v : parseInt(String(v), 10) || 0),
          0
        );
        const isCountBased = slots.length > 0 || (totalDeliverables > 0 && totalDeliverables <= 50);

        return (
          <div className="p-4 rounded-xl bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-[#30303D] shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs uppercase font-bold tracking-wider text-[#5A5852] dark:text-[#A3A0B0] flex items-center gap-1.5">
                <PieChart className="w-3.5 h-3.5 text-violet-600 dark:text-[#A78BFA]" />
                <span>Deliverable Format Breakdown</span>
              </h4>
              {isCountBased && (
                <span className="text-[11px] font-mono text-violet-800 bg-violet-100 border-violet-200 dark:text-[#A78BFA] dark:bg-[#A78BFA]/10 px-2 py-0.5 rounded border dark:border-[#A78BFA]/20 font-medium">
                  {totalDeliverables} Total Deliverables
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              {Object.entries(effectiveRatios).map(([fmt, val]) => {
                const count = typeof val === "number" ? val : parseInt(String(val), 10) || 0;
                const percentage = totalDeliverables > 0 ? Math.round((count / totalDeliverables) * 100) : 0;

                return (
                  <div
                    key={fmt}
                    className="p-3 rounded-lg bg-[#F7F6F3] dark:bg-[#20202A] border border-black/[0.06] dark:border-[#30303D] text-center space-y-1"
                  >
                    <span className="text-[10px] uppercase font-bold text-[#5A5852] dark:text-[#A3A0B0] block tracking-wider">
                      {fmt.replace(/_/g, " ")}
                    </span>
                    <div className="flex items-baseline justify-center gap-1.5">
                      <span className="text-lg font-bold text-[#191919] dark:text-[#F2F0F7] font-mono">
                        {isCountBased ? count : `${count}%`}
                      </span>
                      {isCountBased && (
                        <span className="text-xs text-violet-700 dark:text-[#A78BFA] font-medium font-mono">
                          ({percentage}%)
                        </span>
                      )}
                    </div>
                    {isCountBased && (
                      <span className="text-[10px] text-[#5A5852] dark:text-[#A3A0B0] block">
                        {count === 1 ? "deliverable" : "deliverables"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
