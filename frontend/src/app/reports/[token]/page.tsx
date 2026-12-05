"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { analyticsApi, PublicClientReport } from "@/lib/api";
import {
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  MessageCircle,
  RefreshCw,
  Share2,
  Sparkles,
  TrendingUp,
} from "lucide-react";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function PublicClientReportContent() {
  const params = useParams();
  const token = (params?.token as string) || "";

  const [report, setReport] = useState<PublicClientReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    analyticsApi
      .getPublicReport(token)
      .then((data) => setReport(data))
      .catch((err) => setError(err?.message || "Report link is invalid or expired."))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#101014] text-[#F2F0F7] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="w-7 h-7 text-[#A78BFA] animate-spin" />
          <p className="text-xs font-mono text-[#A3A0B0]">Loading client report...</p>
        </div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="min-h-screen bg-[#101014] text-[#F2F0F7] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-white/[0.08] bg-[#17171E] p-8 text-center space-y-3">
          <BarChart3 className="w-8 h-8 text-rose-400 mx-auto" />
          <h1 className="text-base font-bold">Report Unavailable</h1>
          <p className="text-xs text-[#A3A0B0]">{error || "This report link could not be found."}</p>
        </div>
      </div>
    );
  }

  const accent = report.agency_brand_color || "#A78BFA";
  const monthLabel = MONTHS[(report.month - 1) % 12] || `Month ${report.month}`;
  const { execution, sentiment } = report;
  const totalSentiment = sentiment.positive_count + sentiment.neutral_count + sentiment.negative_count;
  const posPct = totalSentiment ? Math.round((sentiment.positive_count / totalSentiment) * 100) : 0;
  const neuPct = totalSentiment ? Math.round((sentiment.neutral_count / totalSentiment) * 100) : 0;
  const negPct = totalSentiment ? Math.max(0, 100 - posPct - neuPct) : 0;

  return (
    <div className="min-h-screen bg-[#101014] text-[#F2F0F7] pb-16">
      <header className="sticky top-0 z-30 bg-[#17171E]/95 backdrop-blur border-b border-white/[0.08]">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-8 h-8 rounded-xl bg-[#20202A] border border-white/[0.08] flex items-center justify-center overflow-hidden"
              style={{ color: accent }}
            >
              {report.agency_logo_url ? (
                <img src={report.agency_logo_url} alt={report.agency_name || "Agency"} className="w-full h-full object-contain p-1" />
              ) : (
                <Sparkles className="w-4 h-4" style={{ color: accent }} />
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold">{report.agency_name || "Breiva"}</span>
              <span
                className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border uppercase"
                style={{ color: accent, backgroundColor: `${accent}1A`, borderColor: `${accent}4D` }}
              >
                Client Performance Report
              </span>
            </div>
          </div>
          <span className="text-xs font-mono text-[#A3A0B0]">
            {monthLabel} {report.year}
          </span>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">{report.client_name}</h1>
          <p className="text-xs text-[#A3A0B0]">
            Monthly delivery, community sentiment, and top-performing content summary.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Agency Execution & Approval Velocity */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#17171E] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Delivery &amp; Approval Velocity
              </h2>
              <span className="text-[11px] font-mono text-[#A3A0B0]">
                {execution.total_deliverables} deliverables
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#101014] border border-white/[0.06] p-3">
                <div className="text-[10px] font-mono text-[#A3A0B0] uppercase">Published</div>
                <div className="text-xl font-bold mt-1">{execution.published_count}</div>
              </div>
              <div className="rounded-xl bg-[#101014] border border-white/[0.06] p-3">
                <div className="text-[10px] font-mono text-[#A3A0B0] uppercase">On-Time</div>
                <div className="text-xl font-bold mt-1 text-emerald-400">{execution.on_time_rate}%</div>
              </div>
              <div className="rounded-xl bg-[#101014] border border-white/[0.06] p-3">
                <div className="text-[10px] font-mono text-[#A3A0B0] uppercase">Avg Approval</div>
                <div className="text-xl font-bold mt-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#A3A0B0]" />
                  {execution.avg_approval_hours !== null ? `${execution.avg_approval_hours}h` : "—"}
                </div>
              </div>
            </div>
          </div>

          {/* Community Sentiment & Inbox SLA */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#17171E] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <TrendingUp className="w-4 h-4" style={{ color: accent }} />
                Community Sentiment &amp; Inbox SLA
              </h2>
              <span className="text-[11px] font-mono text-[#A3A0B0]">
                {sentiment.total_comments} comments
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-[#101014] overflow-hidden flex">
              {posPct > 0 && <div style={{ width: `${posPct}%` }} className="bg-emerald-500" title={`Positive ${posPct}%`} />}
              {neuPct > 0 && <div style={{ width: `${neuPct}%` }} className="bg-slate-500" title={`Neutral ${neuPct}%`} />}
              {negPct > 0 && <div style={{ width: `${negPct}%` }} className="bg-rose-500" title={`Negative ${negPct}%`} />}
            </div>
            <div className="flex items-center justify-between text-xs text-[#A3A0B0] font-mono">
              <span className="text-emerald-400">Positive {posPct}%</span>
              <span>Neutral {neuPct}%</span>
              <span className="text-rose-400">Negative {negPct}%</span>
              <span>Reply Rate {sentiment.reply_rate}%</span>
            </div>
          </div>
        </div>

        {/* Top Performing Posts */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#17171E] p-5 space-y-4">
          <h2 className="text-sm font-bold">Top Published Posts</h2>
          {report.top_posts.length === 0 ? (
            <p className="text-xs text-[#A3A0B0]">No published posts recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {report.top_posts.map((post) => (
                <div key={post.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{post.title}</div>
                    <div className="text-[10px] font-mono text-[#A3A0B0] uppercase mt-0.5">
                      {post.platform} • {post.deliverable_type}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono text-[#A3A0B0] shrink-0">
                    <span className="flex items-center gap-1"><Heart className="w-3.5 h-3.5 text-rose-400" /> {post.likes_count}</span>
                    <span className="flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5 text-sky-400" /> {post.comments_count}</span>
                    <span className="flex items-center gap-1"><Share2 className="w-3.5 h-3.5 text-emerald-400" /> {post.shares_count}</span>
                    {post.live_post_url && (
                      <a href={post.live_post_url} target="_blank" rel="noreferrer" className="text-[#A78BFA] hover:underline">
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function PublicClientReportPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#101014] text-[#F2F0F7] flex items-center justify-center">
          <p className="text-xs font-mono text-[#A3A0B0]">Loading client report...</p>
        </div>
      }
    >
      <PublicClientReportContent />
    </Suspense>
  );
}
