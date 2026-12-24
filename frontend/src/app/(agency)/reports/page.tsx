"use client";

import React, { useState, useEffect, useCallback, Suspense, useMemo } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useLiveRefresh } from "@/lib/use-live-refresh";
import { clientApi, publishingApi, analyticsApi, MonthlyReport, LiveMetaPostItem, ClientAnalyticsBenchmarks, ClientAnalyticsOverview, CompetitorBenchmarkData, AudienceInsightsData } from "@/lib/api";
import {
  BarChart3,
  TrendingUp,
  Eye,
  Heart,
  MessageCircle,
  Sparkles,
  Calendar,
  Building2,
  ExternalLink,
  Printer,
  RefreshCw,
  Copy,
  Check,
  Film,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  Layers,
  ArrowUpRight,
  Share2,
  Filter,
  ArrowUpDown,
  Download,
  Activity,
  SlidersHorizontal,
  DollarSign,
  Users,
  Globe,
  ShieldCheck,
  Award,
  Zap,
  PieChart,
  Info,
  Radio,
  CheckCheck,
  CalendarDays,
  Target,
} from "lucide-react";

interface ClientOption {
  id: string;
  business_name: string;
  industry?: string | null;
  status?: string;
}

const MONTHS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

function getClientInitials(name: string): string {
  if (!name) return "CL";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatCurrency(amount: number, currency: string = "INR"): string {
  if (currency === "INR") {
    return "₹" + Math.round(amount).toLocaleString("en-IN");
  }
  return "$" + Math.round(amount).toLocaleString("en-US");
}

// ─────────────────────────────────────────────────────────────────────────────
// CHART 1: Interactive Time-Series Area Chart
// ─────────────────────────────────────────────────────────────────────────────
function EngagementTrendChart({ posts }: { posts: LiveMetaPostItem[] }) {
  const [hoveredPoint, setHoveredPoint] = useState<{
    date: string;
    likes: number;
    comments: number;
    count: number;
    sampleCaption: string;
    x: number;
    y: number;
  } | null>(null);

  const dailyData = useMemo(() => {
    const map = new Map<string, { date: string; likes: number; comments: number; count: number; rawDate: Date; sampleCaption: string }>();

    posts.forEach((p) => {
      if (!p.timestamp) return;
      const d = new Date(p.timestamp);
      if (isNaN(d.getTime())) return;
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      const existing = map.get(key) || {
        date: label,
        likes: 0,
        comments: 0,
        count: 0,
        rawDate: d,
        sampleCaption: p.caption || "",
      };
      existing.likes += p.likes_count || 0;
      existing.comments += p.comments_count || 0;
      existing.count += 1;
      map.set(key, existing);
    });

    const list = Array.from(map.values()).sort((a, b) => a.rawDate.getTime() - b.rawDate.getTime());
    if (list.length === 1) {
      const prev = new Date(list[0].rawDate.getTime() - 86400000);
      list.unshift({
        date: prev.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        likes: 0,
        comments: 0,
        count: 0,
        rawDate: prev,
        sampleCaption: "",
      });
    }
    return list;
  }, [posts]);

  if (dailyData.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-[#6B6A65] dark:text-[#A3A0B0] italic bg-[#F7F6F3] dark:bg-[#101014] rounded-xl border border-black/[0.08] dark:border-white/[0.08]">
        No post timeline data available yet.
      </div>
    );
  }

  const width = 600;
  const height = 180;
  const padLeft = 35;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 25;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(...dailyData.map((d) => d.likes + d.comments), 3);

  const points = dailyData.map((d, i) => {
    const x = padLeft + (i / Math.max(1, dailyData.length - 1)) * plotW;
    const y = height - padBottom - ((d.likes + d.comments) / maxVal) * plotH;
    return { ...d, x, y };
  });

  const lineD = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaD = `${lineD} L ${points[points.length - 1].x.toFixed(1)} ${height - padBottom} L ${points[0].x.toFixed(1)} ${height - padBottom} Z`;

  return (
    <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3 shadow-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]" />
          <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight">
            Audience Engagement Velocity Over Time
          </h3>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-violet-500/10 text-violet-700 dark:text-[#A78BFA] border border-violet-500/25 dark:border-[#A78BFA]/30 font-bold">
          {dailyData.length} Active Days Tracked
        </span>
      </div>

      <div className="relative w-full aspect-[600/180] bg-[#F7F6F3] dark:bg-[#101014] rounded-xl border border-black/[0.06] dark:border-white/[0.06] p-2 overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines */}
          {[0, 0.5, 1].map((pct, idx) => {
            const gy = padTop + pct * plotH;
            const labelVal = Math.round(maxVal * (1 - pct));
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={gy}
                  x2={width - padRight}
                  y2={gy}
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                />
                <text x={padLeft - 6} y={gy + 3} textAnchor="end" fill="#71717A" fontSize="9" fontFamily="monospace">
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* Area & Line Paths */}
          <path d={areaD} fill="url(#trendGrad)" />
          <path
            d={lineD}
            fill="none"
            stroke="#A78BFA"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Points */}
          {points.map((p, idx) => (
            <g key={idx}>
              <circle
                cx={p.x}
                cy={p.y}
                r={hoveredPoint?.x === p.x ? 6 : 4}
                fill="#101014"
                stroke="#A78BFA"
                strokeWidth="2.5"
                className="cursor-pointer transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
                onMouseEnter={() => setHoveredPoint(p)}
                onMouseLeave={() => setHoveredPoint(null)}
              />
              <text
                x={p.x}
                y={height - 8}
                textAnchor="middle"
                fill="#A3A0B0"
                fontSize="9"
                fontFamily="monospace"
              >
                {p.date}
              </text>
            </g>
          ))}
        </svg>

        {/* Floating Tooltip */}
        {hoveredPoint && (
          <div
            className="absolute z-20 pointer-events-none bg-white dark:bg-[#17171E] border border-[#A78BFA]/50 shadow-xl px-2.5 py-1.5 rounded-lg text-left text-xs font-mono"
            style={{
              left: `${(hoveredPoint.x / width) * 100}%`,
              top: `${Math.max(15, (hoveredPoint.y / height) * 100 - 30)}%`,
              transform: "translate(-50%, -100%)",
            }}
          >
            <div className="text-[11px] text-[#A78BFA] font-bold">{hoveredPoint.date}</div>
            <div className="text-[#191919] dark:text-[#F2F0F7] text-[11px] font-bold mt-0.5">
              ♥ {hoveredPoint.likes} Likes &bull; 💬 {hoveredPoint.comments} Comments
            </div>
            {hoveredPoint.sampleCaption && (
              <div className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] line-clamp-1 max-w-[160px] mt-0.5">
                &ldquo;{hoveredPoint.sampleCaption}&rdquo;
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CHART 2: Interaction Composition Donut Chart
// ─────────────────────────────────────────────────────────────────────────────
function EngagementDonutChart({ likes, comments, shares }: { likes: number; comments: number; shares: number }) {
  const rawTotal = likes + comments + shares;
  const total = Math.max(rawTotal, 1);
  const likesPct = rawTotal === 0 ? 0 : Math.round((likes / total) * 100);
  const commentsPct = rawTotal === 0 ? 0 : Math.round((comments / total) * 100);
  const sharesPct = rawTotal === 0 ? 0 : Math.max(0, 100 - likesPct - commentsPct);

  const r = 38;
  const circ = 2 * Math.PI * r;
  const likesDash = (likes / total) * circ;
  const commentsDash = (comments / total) * circ;
  const sharesDash = (shares / total) * circ;

  return (
    <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3.5 shadow-xs flex flex-col justify-between">
      <div className="flex items-center justify-between text-xs">
        <span className="font-heading font-bold text-[#191919] dark:text-[#F2F0F7] flex items-center gap-1.5">
          <PieChart className="w-4 h-4 text-[#E16F7B]" />
          Interaction Mix
        </span>
        <span className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] bg-[#F7F6F3] dark:bg-[#101014] px-2 py-0.5 rounded border border-black/[0.06] dark:border-white/[0.06]">
          {likes + comments + shares} Total
        </span>
      </div>

      <div className="flex items-center justify-center gap-5 my-auto">
        <div className="relative w-24 h-24 shrink-0">
          <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
            <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" />
            <circle
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke="#E16F7B"
              strokeWidth="12"
              strokeDasharray={`${likesDash} ${circ}`}
              strokeDashoffset="0"
            />
            <circle
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke="#69A9D8"
              strokeWidth="12"
              strokeDasharray={`${commentsDash} ${circ}`}
              strokeDashoffset={-likesDash}
            />
            {shares > 0 && (
              <circle
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke="#45B88A"
                strokeWidth="12"
                strokeDasharray={`${sharesDash} ${circ}`}
                strokeDashoffset={-(likesDash + commentsDash)}
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-sm font-bold font-mono text-[#191919] dark:text-[#F2F0F7]">{likes + comments + shares}</span>
            <span className="text-[8px] font-mono uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0]">Interactions</span>
          </div>
        </div>

        <div className="space-y-2 font-mono text-xs flex-1">
          <div className="flex items-center justify-between p-1.5 rounded-lg bg-[#F7F6F3] dark:bg-[#101014] border border-white/[0.04]">
            <span className="flex items-center gap-1.5 text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
              <span className="w-2 h-2 rounded-full bg-[#E16F7B]" /> Likes
            </span>
            <span className="font-bold text-[#191919] dark:text-[#F2F0F7] text-[11px]">{likes} ({likesPct}%)</span>
          </div>
          <div className="flex items-center justify-between p-1.5 rounded-lg bg-[#F7F6F3] dark:bg-[#101014] border border-white/[0.04]">
            <span className="flex items-center gap-1.5 text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
              <span className="w-2 h-2 rounded-full bg-[#69A9D8]" /> Comments
            </span>
            <span className="font-bold text-[#191919] dark:text-[#F2F0F7] text-[11px]">{comments} ({commentsPct}%)</span>
          </div>
          <div className="flex items-center justify-between p-1.5 rounded-lg bg-[#F7F6F3] dark:bg-[#101014] border border-white/[0.04]">
            <span className="flex items-center gap-1.5 text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
              <span className="w-2 h-2 rounded-full bg-[#45B88A]" /> Shares
            </span>
            <span className="font-bold text-[#191919] dark:text-[#F2F0F7] text-[11px]">{shares} ({sharesPct}%)</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CHART 3: Day-of-Week Best Posting Time Heatmap
// ─────────────────────────────────────────────────────────────────────────────
function DayOfWeekEngagementChart({ posts }: { posts: LiveMetaPostItem[] }) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayStats = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    posts.forEach((p) => {
      if (!p.timestamp) return;
      const d = new Date(p.timestamp);
      if (isNaN(d.getTime())) return;
      counts[d.getDay()] += (p.likes_count || 0) + (p.comments_count || 0);
    });
    const rawMax = Math.max(...counts);
    const maxVal = Math.max(rawMax, 1);
    const peakIdx = rawMax > 0 ? counts.indexOf(rawMax) : -1;
    return {
      counts,
      maxVal,
      peakDay: peakIdx >= 0 ? days[peakIdx] : null,
      peakCount: rawMax,
    };
  }, [posts]);

  return (
    <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3.5 shadow-xs">
      <div className="flex items-center justify-between text-xs">
        <span className="font-heading font-bold text-[#191919] dark:text-[#F2F0F7] flex items-center gap-1.5">
          <CalendarDays className="w-4 h-4 text-[#E5AA58]" />
          Best Day to Publish
        </span>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#E5AA58]/10 text-[#E5AA58] border border-[#E5AA58]/30 font-bold">
          {dayStats.peakDay
            ? `⭐ Peak: ${dayStats.peakDay} (${dayStats.peakCount} interactions)`
            : "No interactions yet"}
        </span>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center font-mono pt-1">
        {days.map((day, idx) => {
          const count = dayStats.counts[idx];
          const heightPct = Math.max(14, Math.round((count / dayStats.maxVal) * 100));
          const isPeak = dayStats.counts[idx] === dayStats.maxVal && dayStats.maxVal > 0;

          return (
            <div key={day} className="flex flex-col items-center justify-end h-28 space-y-1.5 group">
              <span className="text-[11px] font-bold text-[#6B6A65] dark:text-[#A3A0B0] group-hover:text-[#F2F0F7]">{count}</span>
              <div className="w-full bg-[#F7F6F3] dark:bg-[#101014] rounded-lg h-20 flex items-end p-1 border border-white/[0.04]">
                <div
                  className={`w-full rounded transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-300 ${
                    isPeak
                      ? "bg-gradient-to-t from-[#A78BFA] to-[#45B88A] shadow-xs"
                      : count > 0
                      ? "bg-[#A78BFA]/50 hover:bg-[#A78BFA]"
                      : "bg-white/[0.04]"
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              </div>
              <span className={`text-[11px] ${isPeak ? "text-[#45B88A] font-bold" : "text-[#6B6A65] dark:text-[#A3A0B0]"}`}>{day}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPETITOR BENCHMARKING CARD (Meta `business_discovery` Advanced Access)
// ─────────────────────────────────────────────────────────────────────────────
function CompetitorBenchmarkCard({
  agencyId,
  clientId,
  token,
  clientFollowers,
  clientAvgEng,
}: {
  agencyId: string;
  clientId: string;
  token: string;
  clientFollowers: number;
  clientAvgEng: number;
}) {
  const [handle, setHandle] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CompetitorBenchmarkData | null>(null);

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = handle.trim().replace(/^@/, "");
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    try {
      const res = await publishingApi.competitorBenchmark(agencyId, clientId, cleaned, token);
      setData(res);
    } catch (err: unknown) {
      setData(null);
      setError(err instanceof Error ? err.message : "Could not load competitor profile.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-black/[0.06] dark:border-white/[0.06]">
        <div>
          <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight flex items-center gap-2">
            <Target className="w-4 h-4 text-[#A78BFA]" />
            <span>Competitor Benchmark</span>
          </h3>
          <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
            Compare this client against any public Instagram Business or Creator handle via live Meta Business Discovery.
          </p>
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/20 font-semibold">
          ADVANCED ACCESS
        </span>
      </div>

      <form onSubmit={handleCompare} className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          placeholder="Enter public IG handle (e.g. nike)"
          className="flex-1 min-w-[200px] px-3 py-2 rounded-xl text-xs bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] text-[#191919] dark:text-[#F2F0F7] placeholder:text-[#8C8A84] focus:outline-none focus:ring-2 focus:ring-[#A78BFA]/40"
        />
        <button
          type="submit"
          disabled={loading || !handle.trim()}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#191919] dark:bg-[#A78BFA] text-white dark:text-[#101014] hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Loading..." : "Compare"}
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {data && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]">
              <div className="text-[10px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">@{data.username} Followers</div>
              <div className="text-lg font-mono font-bold text-[#191919] dark:text-[#F2F0F7]">{data.followers_count.toLocaleString()}</div>
              <div className="text-[10px] text-[#6B6A65] dark:text-[#A3A0B0]">vs {clientFollowers.toLocaleString()} client</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]">
              <div className="text-[10px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">Total Posts</div>
              <div className="text-lg font-mono font-bold text-[#191919] dark:text-[#F2F0F7]">{data.media_count.toLocaleString()}</div>
              <div className="text-[10px] text-[#6B6A65] dark:text-[#A3A0B0]">sampled last {data.sample_size}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]">
              <div className="text-[10px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">Avg Engagement</div>
              <div className="text-lg font-mono font-bold text-[#191919] dark:text-[#F2F0F7]">{data.avg_engagement}</div>
              <div className="text-[10px] text-[#6B6A65] dark:text-[#A3A0B0]">vs {clientAvgEng} client</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]">
              <div className="text-[10px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">Est. ERF</div>
              <div className="text-lg font-mono font-bold text-emerald-700 dark:text-emerald-400">{data.estimated_erf_pct}%</div>
              <div className="text-[10px] text-[#6B6A65] dark:text-[#A3A0B0]">avg eng / followers</div>
            </div>
          </div>

          {data.recent_posts.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase">
                Recent @{data.username} Posts
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {data.recent_posts.map((p) => (
                  <a
                    key={p.id}
                    href={p.permalink || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] hover:border-[#A78BFA]/50 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">
                      <span>{p.media_type}</span>
                      <span>♥ {p.likes_count.toLocaleString()} · 💬 {p.comments_count.toLocaleString()}</span>
                    </div>
                    <p className="text-xs text-[#191919] dark:text-[#F2F0F7] line-clamp-2">
                      {p.caption || "(No caption)"}
                    </p>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AUDIENCE DEMOGRAPHICS & BEST TIME TO POST (`instagram_manage_insights`)
// ─────────────────────────────────────────────────────────────────────────────
function AudienceInsightsCard({
  agencyId,
  clientId,
  token,
}: {
  agencyId: string;
  clientId: string;
  token: string;
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<AudienceInsightsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await publishingApi.audienceInsights(agencyId, clientId, token);
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load audience insights.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-black/[0.06] dark:border-white/[0.06]">
        <div>
          <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0F7B6C] dark:text-[#45B88A]" />
            <span>Audience Demographics &amp; Best Time to Post</span>
          </h3>
          <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
            Top cities, countries, age/gender split, and peak follower activity hours from Meta Insights.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30 cursor-pointer disabled:opacity-50"
        >
          {loading ? "Loading..." : data ? "Refresh Insights" : "Load Insights"}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {data && !data.available && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
          {data.demographics_note || "Audience insights are not available yet for this account."}
        </div>
      )}

      {data && data.available && (
        <div className="space-y-4">
          {data.peak_hours_utc.length > 0 && (
            <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30">
              <div className="text-[10px] font-mono uppercase font-semibold text-emerald-700 dark:text-emerald-300">
                Best Hours to Post (Peak Online Followers)
              </div>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {data.peak_hours_utc.map((hr) => (
                  <span
                    key={hr}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#101014] border border-emerald-300 dark:border-emerald-500/30 text-xs font-mono font-bold text-[#191919] dark:text-[#F2F0F7]"
                  >
                    {hr}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { title: "Top Cities", items: data.top_cities },
              { title: "Top Countries", items: data.top_countries },
              { title: "Age & Gender", items: data.age_gender },
            ].map((group) => (
              <div
                key={group.title}
                className="p-3.5 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] space-y-2"
              >
                <div className="text-[11px] font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0] uppercase">
                  {group.title}
                </div>
                {group.items.length === 0 ? (
                  <div className="text-xs text-[#8C8A84] italic">No breakdown returned</div>
                ) : (
                  <div className="space-y-1.5">
                    {group.items.map((item) => (
                      <div key={item.label} className="flex items-center justify-between text-xs gap-2">
                        <span className="truncate text-[#191919] dark:text-[#F2F0F7]">{item.label}</span>
                        <span className="font-mono font-semibold text-[#6B6A65] dark:text-[#A3A0B0]">
                          {item.value.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CHART 4: Content Format Performance Comparison
// ─────────────────────────────────────────────────────────────────────────────
function FormatPerformanceComparison({ posts }: { posts: LiveMetaPostItem[] }) {
  const stats = useMemo(() => {
    let videoLikes = 0, videoComments = 0, videoSaves = 0, videoShares = 0, videoReach = 0, videoCount = 0;
    let photoLikes = 0, photoComments = 0, photoSaves = 0, photoShares = 0, photoReach = 0, photoCount = 0;
    let carouselLikes = 0, carouselComments = 0, carouselSaves = 0, carouselShares = 0, carouselReach = 0, carouselCount = 0;

    posts.forEach((p) => {
      const type = (p.media_type || "IMAGE").toUpperCase();
      const l = p.likes_count || 0;
      const c = p.comments_count || 0;
      const sv = p.saved_count || 0;
      const sh = p.shares_count || 0;
      const r = p.reach_count || 0;

      if (type.includes("VIDEO") || type.includes("REEL")) {
        videoLikes += l;
        videoComments += c;
        videoSaves += sv;
        videoShares += sh;
        videoReach += r;
        videoCount += 1;
      } else if (type.includes("CAROUSEL")) {
        carouselLikes += l;
        carouselComments += c;
        carouselSaves += sv;
        carouselShares += sh;
        carouselReach += r;
        carouselCount += 1;
      } else {
        photoLikes += l;
        photoComments += c;
        photoSaves += sv;
        photoShares += sh;
        photoReach += r;
        photoCount += 1;
      }
    });

    const build = (name: string, count: number, likes: number, comments: number, saves: number, shares: number, reach: number, color: string) => {
      const totalEng = likes + comments + saves + shares;
      return {
        name,
        count,
        likes,
        comments,
        saves,
        shares,
        reach,
        avgReach: count > 0 ? Math.round(reach / count) : 0,
        errPct: reach > 0 ? ((totalEng / reach) * 100).toFixed(1) : null,
        avg: count > 0 ? (totalEng / count).toFixed(1) : "0.0",
        color,
      };
    };

    return [
      build("Reels & Videos", videoCount, videoLikes, videoComments, videoSaves, videoShares, videoReach, "#A78BFA"),
      build("Single Photos & Graphics", photoCount, photoLikes, photoComments, photoSaves, photoShares, photoReach, "#69A9D8"),
      build("Carousels & Decks", carouselCount, carouselLikes, carouselComments, carouselSaves, carouselShares, carouselReach, "#45B88A"),
    ];
  }, [posts]);

  return (
    <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-6 space-y-4 shadow-xs">
      <div className="flex items-center justify-between pb-2 border-b border-black/[0.08] dark:border-white/[0.08]">
        <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#A78BFA]" />
          <span>Content Format Effectiveness</span>
        </h3>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#45B88A]/10 text-[#0F7B6C] dark:text-[#45B88A] border border-[#45B88A]/30 font-bold">
          Avg Interactions, Reach &amp; Saves
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.name} className="p-3.5 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#191919] dark:text-[#F2F0F7]">{s.name}</span>
              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.06] text-[#6B6A65] dark:text-[#A3A0B0]">
                {s.count} posts
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2 font-mono">
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[#191919] dark:text-[#F2F0F7]">{s.avg}</span>
                <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">avg eng</span>
              </div>
              {s.errPct !== null && (
                <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                  {s.errPct}% ERR
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] pt-1.5 border-t border-black/[0.06] dark:border-white/[0.06]">
              <span className="text-rose-600 dark:text-[#E16F7B]">♥ {s.likes}</span>
              <span>&bull;</span>
              <span className="text-sky-700 dark:text-[#69A9D8]">💬 {s.comments}</span>
              <span>&bull;</span>
              <span className="text-violet-700 dark:text-[#A78BFA]">🔖 {s.saves}</span>
              {s.shares > 0 && (
                <>
                  <span>&bull;</span>
                  <span className="text-emerald-700 dark:text-[#45B88A]">↗ {s.shares}</span>
                </>
              )}
              {s.avgReach > 0 && (
                <span className="w-full text-[10px] text-[#6B6A65] dark:text-[#A3A0B0]">
                  Avg reach: <strong className="text-[#191919] dark:text-[#F2F0F7]">{s.avgReach.toLocaleString()}</strong> / post
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENT 5: Itemized Transparent Financial Ledger
// ─────────────────────────────────────────────────────────────────────────────
function ItemizedFinancialReceipt({ report }: { report: MonthlyReport }) {
  const roi = report.roi_metrics;
  if (!roi) return null;

  const formatParts: string[] = [];
  if ((roi.videos_count ?? 0) > 0) formatParts.push(`${roi.videos_count} Video/Reel @ ₹15k`);
  if ((roi.carousels_count ?? 0) > 0) formatParts.push(`${roi.carousels_count} Carousel @ ₹10k`);
  if ((roi.images_count ?? 0) > 0) formatParts.push(`${roi.images_count} Static/Graphic @ ₹6k`);
  if ((roi.other_count ?? 0) > 0) formatParts.push(`${roi.other_count} Other @ ₹4k`);
  const assetBreakdownText =
    formatParts.length > 0
      ? `${report.deliverables_delivered} Approved Assets (${formatParts.join(", ")})`
      : `${report.deliverables_delivered} Approved Assets (Studio Benchmark)`;

  const accountLabels =
    roi.connected_account_labels && roi.connected_account_labels.length > 0
      ? roi.connected_account_labels.join(" + ")
      : "Connected client channels";

  const hasRetainer = roi.is_retainer_configured !== false && roi.monthly_retainer_fee > 0;

  return (
    <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-6 space-y-4 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-black/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-600 dark:text-[#E5AA58]" />
          <div>
            <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight">
              Itemized Earned Media Value (EMV) &amp; Agency Cost Ledger
            </h3>
            <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
              Line-item audit showing how {formatCurrency(roi.estimated_earned_media_value, roi.currency)} realized EMV was computed for {report.client_name}
            </p>
          </div>
        </div>
        <span className="text-xs font-mono text-[#6B6A65] dark:text-[#A3A0B0] self-start sm:self-auto bg-[#F7F6F3] dark:bg-[#101014] px-3 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08]">
          Total Realized Value: <strong className="text-emerald-600 dark:text-[#45B88A]">{formatCurrency(roi.estimated_earned_media_value, roi.currency)}</strong>
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs font-mono">
          <thead>
            <tr className="border-b border-black/[0.06] dark:border-white/[0.06] text-[11px] uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0]">
              <th className="pb-2">Value Component</th>
              <th className="pb-2">Source / Evidence</th>
              <th className="pb-2">Benchmark Valuation Rate</th>
              <th className="pb-2 text-right">Realized Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.04] text-[11px]">
            <tr>
              <td className="py-2.5 text-violet-700 dark:text-[#A78BFA] font-bold">1. Creative Asset Production</td>
              <td className="py-2.5 text-[#191919] dark:text-[#F2F0F7]">{assetBreakdownText}</td>
              <td className="py-2.5 text-[#6B6A65] dark:text-[#A3A0B0]">Standard studio replacement cost</td>
              <td className="py-2.5 text-right font-bold text-[#191919] dark:text-[#F2F0F7]">{formatCurrency(roi.estimated_production_value, roi.currency)}</td>
            </tr>
            <tr>
              <td className="py-2.5 text-rose-600 dark:text-[#E16F7B] font-bold">2. Verified Organic Likes</td>
              <td className="py-2.5 text-[#191919] dark:text-[#F2F0F7]">{report.total_likes.toLocaleString()} Likes</td>
              <td className="py-2.5 text-[#6B6A65] dark:text-[#A3A0B0]">₹40.00 / organic like</td>
              <td className="py-2.5 text-right font-bold text-[#191919] dark:text-[#F2F0F7]">{formatCurrency(report.total_likes * 40, roi.currency)}</td>
            </tr>
            <tr>
              <td className="py-2.5 text-sky-600 dark:text-[#69A9D8] font-bold">3. High-Intent Comments</td>
              <td className="py-2.5 text-[#191919] dark:text-[#F2F0F7]">{report.total_comments.toLocaleString()} Comments</td>
              <td className="py-2.5 text-[#6B6A65] dark:text-[#A3A0B0]">₹125.00 / audience comment</td>
              <td className="py-2.5 text-right font-bold text-[#191919] dark:text-[#F2F0F7]">{formatCurrency(report.total_comments * 125, roi.currency)}</td>
            </tr>
            {(roi.total_saves ?? 0) > 0 && (
              <tr>
                <td className="py-2.5 text-amber-600 dark:text-[#E5AA58] font-bold">4. High-Intent Saves</td>
                <td className="py-2.5 text-[#191919] dark:text-[#F2F0F7]">{(roi.total_saves ?? 0).toLocaleString()} Saves</td>
                <td className="py-2.5 text-[#6B6A65] dark:text-[#A3A0B0]">₹80.00 / post save</td>
                <td className="py-2.5 text-right font-bold text-[#191919] dark:text-[#F2F0F7]">{formatCurrency(roi.saves_valuation ?? 0, roi.currency)}</td>
              </tr>
            )}
            <tr>
              <td className="py-2.5 text-emerald-600 dark:text-[#45B88A] font-bold">{(roi.total_saves ?? 0) > 0 ? "5." : "4."} Verified Audience Reach</td>
              <td className="py-2.5 text-[#191919] dark:text-[#F2F0F7]">{roi.total_audience.toLocaleString()} Followers ({accountLabels})</td>
              <td className="py-2.5 text-[#6B6A65] dark:text-[#A3A0B0]">₹15.00 / verified follower</td>
              <td className="py-2.5 text-right font-bold text-[#191919] dark:text-[#F2F0F7]">{formatCurrency(roi.total_audience * 15, roi.currency)}</td>
            </tr>
            <tr className="border-t border-black/[0.08] dark:border-white/[0.1] bg-[#F7F6F3] dark:bg-[#101014]/60 font-bold">
              <td className="py-3 text-[#191919] dark:text-[#F2F0F7]" colSpan={2}>
                Total Generated Earned Media Value (EMV)
              </td>
              <td className="py-3 text-[#6B6A65] dark:text-[#A3A0B0]">
                {hasRetainer ? `Monthly Retainer: ${formatCurrency(roi.monthly_retainer_fee, roi.currency)}` : "Retainer Not Configured"}
              </td>
              <td className="py-3 text-right text-base text-emerald-600 dark:text-[#45B88A]">
                {formatCurrency(roi.estimated_earned_media_value, roi.currency)}
                <span className="text-xs text-violet-700 dark:text-[#A78BFA] ml-2 block sm:inline">
                  {hasRetainer ? `(${roi.roi_multiplier}x Retainer Multiple)` : "(Set contract retainer for ROI multiple)"}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Agency Cost-to-Serve & Net Margin Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-black/[0.06] dark:border-white/[0.06] text-xs font-mono">
        <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06]">
          <span className="text-[11px] uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0] block">AI Production Cost (Period)</span>
          <span className="text-sm font-bold text-[#191919] dark:text-[#F2F0F7] mt-0.5 block">
            {formatCurrency(roi.ai_production_cost_inr ?? 0, roi.currency)}
            <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] font-normal ml-1.5">
              (${(roi.ai_production_cost_usd ?? 0).toFixed(4)} · {(roi.ai_tokens_used ?? 0).toLocaleString()} tok)
            </span>
          </span>
        </div>
        <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06]">
          <span className="text-[11px] uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0] block">Cost Per Approved Asset</span>
          <span className="text-sm font-bold text-[#191919] dark:text-[#F2F0F7] mt-0.5 block">
            {hasRetainer ? formatCurrency(roi.cost_per_approved_asset, roi.currency) : "—"}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06]">
          <span className="text-[11px] uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0] block">Net Agency Margin (Retainer - AI)</span>
          <span className="text-sm font-bold text-emerald-600 dark:text-[#45B88A] mt-0.5 block">
            {hasRetainer ? formatCurrency(roi.net_agency_margin_inr ?? roi.monthly_retainer_fee, roi.currency) : "—"}
          </span>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN REPORT PAGE COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
function ReportsContent() {
  const router = useRouter();
  const { token, activeAgencyId, agencies, isSpecialist, isLoading } = useAuth();
  const effectiveAgencyId = activeAgencyId || (agencies.length > 0 ? agencies[0].agency_id : null);
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!isLoading && isSpecialist) {
      router.replace("/tasks");
    }
  }, [isLoading, isSpecialist, router]);

  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();

  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);

  const [selectedClientId, setSelectedClientId] = useState<string>(
    searchParams.get("clientId") || ""
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(
    parseInt(searchParams.get("month") || "") || currentMonth
  );
  const [selectedYear, setSelectedYear] = useState<number>(
    parseInt(searchParams.get("year") || "") || currentYear
  );

  const [activeTab, setActiveTab] = useState<"deliverables" | "live_feed" | "benchmarks">("deliverables");
  const [reportView, setReportView] = useState<"overview" | "audience" | "financials">("overview");
  const [platformFilter, setPlatformFilter] = useState<"all" | "instagram" | "facebook" | "linkedin">("all");
  const [sortBy, setSortBy] = useState<"views" | "likes" | "comments" | "engagement">("views");
  const [showRoiInfo, setShowRoiInfo] = useState(false);

  // Track 2: Historical benchmarks & backfill state
  const [benchmarks, setBenchmarks] = useState<ClientAnalyticsBenchmarks | null>(null);
  const [loadingBenchmarks, setLoadingBenchmarks] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillMessage, setBackfillMessage] = useState<string | null>(null);

  useEffect(() => {
    const m = parseInt(searchParams.get("month") || "");
    const y = parseInt(searchParams.get("year") || "");
    if (m && !isNaN(m)) setSelectedMonth(m);
    if (y && !isNaN(y)) setSelectedYear(y);
  }, [searchParams]);

  useEffect(() => {
    const handlePeriodChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ month: number; year: number }>;
      if (customEvent.detail) {
        setSelectedMonth(customEvent.detail.month);
        setSelectedYear(customEvent.detail.year);
      }
    };
    window.addEventListener("agencyos:period-change", handlePeriodChange);
    return () => window.removeEventListener("agencyos:period-change", handlePeriodChange);
  }, []);

  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Load clients list
  useEffect(() => {
    async function fetchClients() {
      if (!token || !effectiveAgencyId) return;
      try {
        setLoadingClients(true);
        const res = (await clientApi.list(effectiveAgencyId, token)) as ClientOption[];
        setClients(res || []);
        if (res && res.length > 0 && !selectedClientId) {
          const matched = searchParams.get("clientId");
          const defaultClient = matched && res.some((c) => c.id === matched) ? matched : res[0].id;
          setSelectedClientId(defaultClient);
        }
      } catch (err: unknown) {
        console.error("Failed to load clients:", err);
      } finally {
        setLoadingClients(false);
      }
    }
    fetchClients();
  }, [token, effectiveAgencyId, selectedClientId, searchParams]);

  // Load Monthly Performance & ROI Report
  const loadReport = useCallback(
    async (silent = false) => {
      if (!token || !effectiveAgencyId || !selectedClientId) return;
      if (!silent) setLoadingReport(true);
      setReportError(null);
      try {
        const data = await publishingApi.monthlyReport(
          effectiveAgencyId,
          selectedClientId,
          token,
          selectedMonth,
          selectedYear
        );
        setReport(data);
      } catch (err: unknown) {
        setReportError(err instanceof Error ? err.message : "Failed to load performance report");
      } finally {
        setLoadingReport(false);
      }
    },
    [token, effectiveAgencyId, selectedClientId, selectedMonth, selectedYear]
  );

  useEffect(() => {
    if (selectedClientId) {
      loadReport();
    }
  }, [selectedClientId, selectedMonth, selectedYear, loadReport]);

  useEffect(() => {
    if (!token || !effectiveAgencyId || !selectedClientId) return;
    analyticsApi
      .getOverview(effectiveAgencyId, selectedClientId, token)
      .then((ov) => setOverview(ov))
      .catch(() => {});
  }, [token, effectiveAgencyId, selectedClientId]);

  // Manual Sync Meta button handles live refreshes on /reports without 20s background polling.

  // Load Historical Benchmarks & Outliers
  const fetchBenchmarks = useCallback(async () => {
    if (!token || !effectiveAgencyId || !selectedClientId) return;
    try {
      setLoadingBenchmarks(true);
      const data = await analyticsApi.getBenchmarks(effectiveAgencyId, selectedClientId, token);
      setBenchmarks(data);
    } catch (e: unknown) {
      console.warn("Failed to load benchmarks:", e);
    } finally {
      setLoadingBenchmarks(false);
    }
  }, [token, effectiveAgencyId, selectedClientId]);

  useEffect(() => {
    if (selectedClientId) {
      fetchBenchmarks();
    }
  }, [selectedClientId, fetchBenchmarks]);

  const handleBackfill = async () => {
    if (!token || !effectiveAgencyId || !selectedClientId || backfilling) return;
    try {
      setBackfilling(true);
      setBackfillMessage("Connecting to Meta Graph API & classifying posts with Breiva AI...");
      const res = await analyticsApi.backfill(effectiveAgencyId, selectedClientId, { limit: 100, days: 180 }, token);
      setBackfillMessage(res.message);
      await fetchBenchmarks();
    } catch (e: unknown) {
      setBackfillMessage(`Backfill failed: ${e instanceof Error ? e.message : "Unknown error"}`);
    } finally {
      setBackfilling(false);
      setTimeout(() => setBackfillMessage(null), 6000);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        loadReport();
      } else if ((e.key === "p" || e.key === "P") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        window.print();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [loadReport]);

  const handleCopySummary = async () => {
    if (!report?.executive_summary) return;
    try {
      await navigator.clipboard.writeText(report.executive_summary);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Fallback
    }
  };

  const [overview, setOverview] = useState<ClientAnalyticsOverview | null>(null);
  const [sharingReport, setSharingReport] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const handleShareReport = async () => {
    if (!token || !effectiveAgencyId || !selectedClientId) return;
    setSharingReport(true);
    try {
      const res = await analyticsApi.shareReport(
        effectiveAgencyId,
        selectedClientId,
        selectedMonth,
        selectedYear,
        token
      );
      const fullUrl = `${window.location.origin}${res.share_url}`;
      await navigator.clipboard.writeText(fullUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 3000);
    } catch {
      // ignore clipboard/share errors
    } finally {
      setSharingReport(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const monthName = MONTHS.find((m) => m.value === selectedMonth)?.label || "Month";
  const years = [currentYear, currentYear - 1, currentYear - 2];

  const filteredDeliverables = useMemo(() => {
    if (!report?.top_deliverables) return [];
    return report.top_deliverables
      .filter((d) => {
        if (platformFilter === "all") return true;
        return (d.platform || "").toLowerCase().includes(platformFilter);
      })
      .sort((a, b) => {
        if (sortBy === "likes") return b.likes_count - a.likes_count;
        if (sortBy === "comments") return b.comments_count - a.comments_count;
        if (sortBy === "engagement") {
          const rateA = a.views_count > 0 ? ((a.likes_count + a.comments_count) / a.views_count) * 100 : 0;
          const rateB = b.views_count > 0 ? ((b.likes_count + b.comments_count) / b.views_count) * 100 : 0;
          return rateB - rateA;
        }
        return b.views_count - a.views_count;
      });
  }, [report?.top_deliverables, platformFilter, sortBy]);

  const filteredLivePosts = useMemo(() => {
    if (!report?.live_meta_posts) return [];
    return report.live_meta_posts.filter((p) => {
      if (platformFilter === "all") return true;
      return (p.platform || "").toLowerCase() === platformFilter;
    });
  }, [report?.live_meta_posts, platformFilter]);

  const instagramCount = useMemo(() => {
    if (!report?.top_deliverables) return 0;
    return report.top_deliverables.filter((d) => (d.platform || "").toLowerCase().includes("instagram")).length;
  }, [report?.top_deliverables]);

  const facebookCount = useMemo(() => {
    if (!report?.top_deliverables) return 0;
    return report.top_deliverables.filter((d) => (d.platform || "").toLowerCase().includes("facebook")).length;
  }, [report?.top_deliverables]);

  const linkedinCount = useMemo(() => {
    if (!report?.top_deliverables) return 0;
    return report.top_deliverables.filter((d) => (d.platform || "").toLowerCase().includes("linkedin")).length;
  }, [report?.top_deliverables]);

  if (!isLoading && isSpecialist) {
    return null;
  }

  const hasMetaProfiles = Boolean(
    report?.instagram_profile?.connected || report?.facebook_profile?.connected
  );

  const chartPosts = useMemo<LiveMetaPostItem[]>(() => {
    if (report?.live_meta_posts && report.live_meta_posts.length > 0) {
      return report.live_meta_posts;
    }
    if (!report?.top_deliverables || report.top_deliverables.length === 0) {
      return [];
    }
    return report.top_deliverables.map((d) => ({
      id: d.id,
      platform: d.platform || "instagram",
      caption: d.title,
      media_type: (d.deliverable_type || "").toUpperCase(),
      permalink: d.live_post_url || "",
      timestamp: d.timestamp || undefined,
      likes_count: d.likes_count || 0,
      comments_count: d.comments_count || 0,
      shares_count: d.shares_count || 0,
      views_count: d.views_count || 0,
      saved_count: d.saved_count || 0,
      is_deliverable_match: true,
      deliverable_title: d.title,
    }));
  }, [report?.live_meta_posts, report?.top_deliverables]);

  return (
    <main className="flex-1 overflow-y-auto p-6 lg:p-8 max-w-7xl mx-auto space-y-6 print:p-0 print:max-w-none text-[#191919] dark:text-[#F2F0F7]">
      {/* ── Editorial Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-black/[0.08] dark:border-white/[0.08] print:border-none">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-[#6B6A65] dark:text-[#A3A0B0]">
            <span>Operations</span>
            <span className="text-white/[0.2]">/</span>
            <span className="text-[#A78BFA] font-medium">Performance & ROI Reports</span>
            <span className="text-white/[0.2]">/</span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#45B88A]/10 text-[#45B88A] border border-[#45B88A]/30 text-[11px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-[#45B88A] animate-pulse" />
              Meta Live Graph API v22.0
            </span>
          </div>
          <h1 className="text-2xl font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-[#191919] dark:text-white" />
            <span>Performance, Charts & ROI Reports</span>
          </h1>
          <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] max-w-2xl leading-relaxed">
            Audit contract retainer SLA delivery, interactive engagement velocity curves, format effectiveness, and itemized Earned Media Value (EMV).
          </p>
        </div>

        <div className="flex items-center gap-2.5 print:hidden">
          <button
            onClick={() => loadReport()}
            disabled={loadingReport || !selectedClientId}
            title="Sync Live Telemetry from Meta (Shortcut: R)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#191919] dark:text-[#F2F0F7] surface-card border border-black/[0.08] dark:border-white/[0.08] hover:bg-[#20202A] rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer disabled:opacity-50 shadow-xs active:scale-[0.98]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingReport ? "animate-spin text-[#A78BFA]" : "text-[#6B6A65] dark:text-[#A3A0B0]"}`} />
            <span className="whitespace-nowrap">Sync Meta</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.2 rounded bg-black/[0.06] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.08] text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">R</kbd>
          </button>

          <button
            onClick={handleShareReport}
            disabled={sharingReport || !selectedClientId}
            title="Copy White-Label Client Report Link"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#191919] dark:text-[#F2F0F7] surface-card border border-black/[0.08] dark:border-white/[0.08] hover:bg-[#20202A] rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer disabled:opacity-50 shadow-xs active:scale-[0.98]"
          >
            {shareCopied ? (
              <Check className="w-3.5 h-3.5 text-[#45B88A]" />
            ) : (
              <Share2 className="w-3.5 h-3.5 text-[#A78BFA]" />
            )}
            <span className="whitespace-nowrap">{shareCopied ? "Link Copied!" : sharingReport ? "Sharing..." : "Share Report"}</span>
          </button>

          <button
            onClick={handlePrint}
            disabled={!report}
            title="Print or Save as PDF (Shortcut: ⌘P)"
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#191919] hover:bg-[#2F2E2B] dark:text-[#101014] dark:bg-[#A78BFA] dark:hover:bg-[#B69BFF] rounded-xl shadow-xs transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer disabled:opacity-50 active:scale-[0.98] whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Export Executive PDF</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.2 rounded bg-white/20 text-white border border-white/25 dark:bg-[#101014]/20 dark:text-[#101014] dark:border-[#101014]/25 text-[11px] font-mono">⌘P</kbd>
          </button>
        </div>
      </div>

      {overview && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#45B88A]" />
                Delivery &amp; Approval Velocity
              </h3>
              <span className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">{overview.execution.total_deliverables} total</span>
            </div>
            <div className="grid grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.03] p-2.5">
                <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase">Published</div>
                <div className="text-lg font-bold mt-0.5">{overview.execution.published_count}</div>
              </div>
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.03] p-2.5">
                <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase">On-Time</div>
                <div className="text-lg font-bold mt-0.5 text-[#45B88A]">{overview.execution.on_time_rate}%</div>
              </div>
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.03] p-2.5">
                <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase">Revision</div>
                <div className="text-lg font-bold mt-0.5">{overview.execution.revision_rate}%</div>
              </div>
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.03] p-2.5">
                <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase">Approval</div>
                <div className="text-lg font-bold mt-0.5">
                  {overview.execution.avg_approval_hours !== null ? `${overview.execution.avg_approval_hours}h` : "—"}
                </div>
              </div>
            </div>
          </div>

          <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#A78BFA]" />
                Community Sentiment &amp; Inbox SLA
              </h3>
              <span className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">{overview.sentiment.total_comments} comments</span>
            </div>
            {(() => {
              const tot = overview.sentiment.positive_count + overview.sentiment.neutral_count + overview.sentiment.negative_count;
              const pos = tot ? Math.round((overview.sentiment.positive_count / tot) * 100) : 0;
              const neu = tot ? Math.round((overview.sentiment.neutral_count / tot) * 100) : 0;
              const neg = tot ? Math.max(0, 100 - pos - neu) : 0;
              return (
                <>
                  <div className="h-2.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.06] overflow-hidden flex">
                    {pos > 0 && <div style={{ width: `${pos}%` }} className="bg-emerald-500" />}
                    {neu > 0 && <div style={{ width: `${neu}%` }} className="bg-slate-400" />}
                    {neg > 0 && <div style={{ width: `${neg}%` }} className="bg-rose-500" />}
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">
                    <span className="text-[#45B88A]">Positive {pos}%</span>
                    <span>Neutral {neu}%</span>
                    <span className="text-rose-400">Negative {neg}%</span>
                    <span>Reply Rate {overview.sentiment.reply_rate}%</span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ── Selector Filters Bar (Linear Toolstrip) ── */}
      <div className="surface-card rounded-xl border border-black/[0.08] dark:border-white/[0.08] p-3 flex flex-wrap items-center justify-between gap-3 shadow-xs print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          {/* Client Selector */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-[#6B6A65] dark:text-[#A3A0B0] flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-violet-600 dark:text-[#A78BFA]" />
              <span>Client:</span>
            </label>
            {loadingClients ? (
              <div className="h-8 w-44 bg-[#EFEFED] dark:bg-[#101014] animate-pulse rounded-lg border border-black/[0.08] dark:border-white/[0.08]" />
            ) : clients.length === 0 ? (
              <span className="text-xs text-[#6B6A65] dark:text-[#71717A] italic">No clients registered</span>
            ) : (
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7] bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-violet-500/50 cursor-pointer transition-colors"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name} {c.industry ? `(${c.industry})` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="h-4 w-[1px] bg-black/[0.08] dark:bg-white/[0.08] hidden sm:block" />

          {/* Month Selector */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-[#6B6A65] dark:text-[#A3A0B0] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-violet-600 dark:text-[#A78BFA]" />
              <span>Period:</span>
            </label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
              className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7] bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-violet-500/50 cursor-pointer transition-colors"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            {/* Year Selector */}
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(parseInt(e.target.value))}
              className="text-xs font-medium text-[#191919] dark:text-[#F2F0F7] bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 focus:border-violet-500/50 cursor-pointer transition-colors"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Client quick link & Avatar Monogram */}
        {selectedClientId && selectedClient && (
          <div className="flex items-center gap-2.5 text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
            <span className="hidden sm:inline">Active Workspace:</span>
            <Link
              href={`/clients/${selectedClientId}`}
              className="font-medium text-[#191919] dark:text-[#F2F0F7] hover:text-[#A78BFA] bg-[#F7F6F3] dark:bg-[#101014] hover:bg-[#20202A] px-2.5 py-1 rounded-lg border border-black/[0.08] dark:border-white/[0.08] inline-flex items-center gap-2 transition-colors group shadow-xs"
            >
              <div className="w-5 h-5 rounded-md bg-[#A78BFA]/20 border border-[#A78BFA]/40 flex items-center justify-center text-[11px] font-mono font-bold text-[#A78BFA]">
                {getClientInitials(selectedClient.business_name)}
              </div>
              <span className="font-semibold text-xs">{selectedClient.business_name}</span>
              <ExternalLink className="w-3 h-3 text-[#6B6A65] dark:text-[#A3A0B0] group-hover:text-[#A78BFA] transition-colors" />
            </Link>
          </div>
        )}
      </div>

      {/* Loading state */}
      {loadingReport && (
        <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-12 text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#A78BFA] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">Compiling live performance & ROI telemetry...</p>
          <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">Auditing active retainer scope and querying Meta Graph API v22.0 for live follower and post metrics</p>
        </div>
      )}

      {/* Error state */}
      {!loadingReport && reportError && (
        <div className="p-5 rounded-2xl bg-[#E16F7B]/10 border border-[#E16F7B]/30 text-[#E16F7B] text-xs font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-[#E16F7B] shrink-0" />
            <div>
              <p className="font-bold text-[#191919] dark:text-[#F2F0F7]">Failed to load performance report</p>
              <p className="text-[#E16F7B] mt-0.5">{reportError}</p>
            </div>
          </div>
          <button
            onClick={() => loadReport()}
            className="px-3 py-1.5 rounded-lg bg-[#E16F7B]/20 text-[#191919] dark:text-[#F2F0F7] hover:bg-[#E16F7B]/30 font-semibold transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Report Data */}
      {!loadingReport && report && (
        <div className="space-y-6">
          {/* Executive Summary Card (Framer / Raycast Surface) */}
          <div className="surface-card rounded-2xl p-6 border border-black/[0.08] dark:border-white/[0.08] space-y-4 relative overflow-hidden shadow-xs print:bg-white print:text-slate-900 print:border-slate-300">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/[0.08] dark:border-white/[0.08] print:border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#EFEFED] dark:bg-[#20202A] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center text-[#A78BFA] shadow-xs print:bg-purple-100 print:text-purple-700">
                  <Sparkles className="w-4 h-4 text-[#A78BFA]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[#A78BFA] print:text-purple-700">
                      Executive Summary &bull; {monthName} {report.year}
                    </h2>
                  </div>
                  <p className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] print:text-slate-900 mt-0.5">
                    {report.client_name}
                  </p>
                </div>
              </div>

              <button
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EFEFED] dark:bg-[#20202A] hover:bg-[#262630] border border-black/[0.08] dark:border-white/[0.08] text-[#191919] dark:text-[#F2F0F7] text-xs font-medium rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer self-start sm:self-auto print:hidden shadow-xs active:scale-[0.98]"
              >
                {copiedSummary ? <Check className="w-3.5 h-3.5 text-[#45B88A]" /> : <Copy className="w-3.5 h-3.5 text-[#6B6A65] dark:text-[#A3A0B0]" />}
                <span>{copiedSummary ? "Copied" : "Copy Brief"}</span>
              </button>
            </div>

            <p className="text-xs text-[#191919] dark:text-[#F2F0F7] leading-relaxed font-normal print:text-slate-800">
              {report.executive_summary}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
              <span className="font-mono text-[11px] bg-[#F7F6F3] dark:bg-[#101014] text-[#6B6A65] dark:text-[#A3A0B0] px-3 py-1 rounded-lg border border-black/[0.08] dark:border-white/[0.08] print:border-slate-200 print:bg-slate-100 print:text-slate-800">
                Scope Target: <strong className="text-[#191919] dark:text-[#F2F0F7] print:text-slate-900">{report.total_scope_quota} items</strong>
              </span>
              <span className="font-mono text-[11px] bg-[#F7F6F3] dark:bg-[#101014] text-[#6B6A65] dark:text-[#A3A0B0] px-3 py-1 rounded-lg border border-black/[0.08] dark:border-white/[0.08] print:border-slate-200 print:bg-slate-100 print:text-slate-800">
                Delivered: <strong className="text-[#191919] dark:text-[#F2F0F7] print:text-slate-900">{report.deliverables_delivered} approved</strong>
              </span>
              <span
                className={`font-mono text-[11px] font-bold px-3 py-1 rounded-lg border ${
                  report.quota_fulfillment_rate >= 100
                    ? "bg-[#45B88A]/10 text-[#45B88A] border-[#45B88A]/30 print:bg-emerald-50 print:text-emerald-800"
                    : report.quota_fulfillment_rate >= 50
                    ? "bg-[#A78BFA]/10 text-[#A78BFA] border-[#A78BFA]/30 print:bg-purple-50 print:text-purple-800"
                    : "bg-[#E5AA58]/10 text-[#E5AA58] border-[#E5AA58]/30 print:bg-amber-50 print:text-amber-800"
                }`}
              >
                Fulfillment: {report.quota_fulfillment_rate}%
              </span>

              {report.roi_metrics && (
                <span
                  className={`font-mono text-[11px] font-bold px-3 py-1 rounded-lg border ${
                    report.roi_metrics.roi_multiplier >= 1.0
                      ? "bg-[#45B88A]/10 text-[#45B88A] border-[#45B88A]/30 print:bg-emerald-50 print:text-emerald-800"
                      : "bg-[#A78BFA]/10 text-[#A78BFA] border-[#A78BFA]/30 print:bg-purple-50 print:text-purple-800"
                  }`}
                >
                  Agency ROI: {report.roi_metrics.roi_multiplier}x Retainer Multiple
                </span>
              )}
            </div>
          </div>

          {/* ── REPORT VIEW TABS (De-cluttered Progressive Disclosure) ── */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-black/[0.08] dark:border-white/[0.08] pb-3 print:hidden">
            {[
              { id: "overview" as const, label: "Overview" },
              { id: "audience" as const, label: "Audience & Competitors" },
              { id: "financials" as const, label: "Financials & ROI" },
            ].map((tab) => {
              const active = reportView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportView(tab.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-[#191919] text-white dark:bg-[#F2F0F7] dark:text-[#101014] shadow-xs"
                      : "text-[#6B6A65] dark:text-[#A3A0B0] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* ── SECTION 1: LIVE META ACCOUNTS & AUDIENCE TELEMETRY ── */}
          {reportView === "overview" && hasMetaProfiles && (
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-6 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/[0.08] dark:border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#E16F7B]/20 via-[#A78BFA]/20 to-[#69A9D8]/20 border border-black/[0.1] dark:border-white/[0.1] flex items-center justify-center text-[#A78BFA]">
                    <Globe className="w-4 h-4 text-[#A78BFA]" />
                  </div>
                  <div>
                    <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight flex items-center gap-2">
                      <span>Live Meta Social Accounts & Audience Telemetry</span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#45B88A]/10 text-[#45B88A] border border-[#45B88A]/30 font-bold">
                        Verified Graph API v22.0
                      </span>
                    </h3>
                    <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
                      Real-time profile status, follower reach, and media count streamed directly from Meta servers
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs font-mono bg-[#F7F6F3] dark:bg-[#101014] px-3 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0]">
                  <Users className="w-3.5 h-3.5 text-[#A78BFA]" />
                  <span>Total Verified Reach:</span>
                  <strong className="text-[#191919] dark:text-[#F2F0F7]">{report.roi_metrics?.total_audience || 0} followers</strong>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Instagram Profile Card */}
                {report.instagram_profile?.connected ? (
                  <div className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] flex flex-col justify-between space-y-4 hover:border-[#E16F7B]/30 transition-colors group">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {report.instagram_profile.profile_picture_url ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={report.instagram_profile.profile_picture_url}
                            alt={report.instagram_profile.username || "Instagram Avatar"}
                            className="w-12 h-12 rounded-full border border-black/[0.1] dark:border-white/[0.1] object-cover ring-2 ring-[#E16F7B]/30"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#E16F7B] to-[#E5AA58] flex items-center justify-center text-white font-bold text-sm">
                            IG
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-[#191919] dark:text-[#F2F0F7] group-hover:text-[#E16F7B] transition-colors">
                              @{report.instagram_profile.username}
                            </span>
                            <span className="w-1.5 h-1.5 rounded-full bg-[#45B88A] inline-block" />
                          </div>
                          <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">{report.instagram_profile.name || "Instagram Business Profile"}</p>
                          {report.instagram_profile.biography && (
                            <p className="text-[11px] text-[#A3A0B0]/80 line-clamp-1 mt-0.5">
                              {report.instagram_profile.biography}
                            </p>
                          )}
                        </div>
                      </div>

                      <a
                        href={`https://www.instagram.com/${report.instagram_profile.username}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#E16F7B] bg-[#E16F7B]/10 hover:bg-[#E16F7B]/20 border border-[#E16F7B]/30 rounded-lg inline-flex items-center gap-1 transition-colors"
                      >
                        <span>View</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.04] text-center font-mono">
                      <div className="p-2 rounded-lg bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-white/[0.04]">
                        <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] block uppercase tracking-wider">Followers</span>
                        <strong className="text-sm text-[#191919] dark:text-[#F2F0F7] mt-0.5 block">{report.instagram_profile.followers_count.toLocaleString()}</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-white/[0.04]">
                        <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] block uppercase tracking-wider">Following</span>
                        <strong className="text-sm text-[#191919] dark:text-[#F2F0F7] mt-0.5 block">{report.instagram_profile.follows_count.toLocaleString()}</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-white/[0.04]">
                        <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] block uppercase tracking-wider">Media</span>
                        <strong className="text-sm text-[#191919] dark:text-[#F2F0F7] mt-0.5 block">{report.instagram_profile.media_count.toLocaleString()}</strong>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06] flex items-center justify-center text-center text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
                    Instagram account not connected for this client.
                  </div>
                )}

                {/* Facebook Page Card */}
                {report.facebook_profile?.connected ? (
                  <div className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] flex flex-col justify-between space-y-4 hover:border-[#69A9D8]/30 transition-colors group">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {report.facebook_profile.avatar_url ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={report.facebook_profile.avatar_url}
                            alt={report.facebook_profile.page_name || "Facebook Page Avatar"}
                            className="w-12 h-12 rounded-full border border-black/[0.1] dark:border-white/[0.1] object-cover ring-2 ring-[#69A9D8]/30"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#69A9D8] to-[#A78BFA] flex items-center justify-center text-white font-bold text-sm">
                            FB
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-[#191919] dark:text-[#F2F0F7] group-hover:text-[#69A9D8] transition-colors">
                              {report.facebook_profile.page_name}
                            </span>
                            <span className="w-1.5 h-1.5 rounded-full bg-[#45B88A] inline-block" />
                          </div>
                          <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">Facebook Official Page</p>
                          <p className="text-[11px] font-mono text-[#A3A0B0]/80 mt-0.5">
                            ID: {report.facebook_profile.id || "Connected"}
                          </p>
                        </div>
                      </div>

                      {report.facebook_profile.link && (
                        <a
                          href={report.facebook_profile.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#69A9D8] bg-[#69A9D8]/10 hover:bg-[#69A9D8]/20 border border-[#69A9D8]/30 rounded-lg inline-flex items-center gap-1 transition-colors"
                        >
                          <span>View</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.04] text-center font-mono">
                      <div className="p-2 rounded-lg bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-white/[0.04]">
                        <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] block uppercase tracking-wider">Followers</span>
                        <strong className="text-sm text-[#191919] dark:text-[#F2F0F7] mt-0.5 block">{report.facebook_profile.followers_count.toLocaleString()}</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-white/[0.04]">
                        <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] block uppercase tracking-wider">Page Fans</span>
                        <strong className="text-sm text-[#191919] dark:text-[#F2F0F7] mt-0.5 block">{report.facebook_profile.fan_count.toLocaleString()}</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-[#17171E] border border-black/[0.08] dark:border-white/[0.04]">
                        <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] block uppercase tracking-wider">Talking About</span>
                        <strong className="text-sm text-[#191919] dark:text-[#F2F0F7] mt-0.5 block">{report.facebook_profile.talking_about_count.toLocaleString()}</strong>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.06] dark:border-white/[0.06] flex items-center justify-center text-center text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
                    Facebook Page not connected for this client.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── SECTION 2: INTERACTIVE VISUAL CHARTS SUITE (5 REAL CHARTS) ── */}
          <div className={`space-y-4 ${reportView === "financials" ? "hidden print:block" : ""}`}>
            <div className="flex items-center justify-between pb-1">
              <div>
                <h2 className="text-base font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-[#A78BFA]" />
                  <span>Audience Telemetry & Visual Analytics</span>
                </h2>
                <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0]">
                  Real-time curves and distribution computed from live Meta Graph API telemetry
                </p>
              </div>
            </div>

            {/* Time-Series Area Chart (Timeline Velocity) */}
            {reportView === "overview" && <EngagementTrendChart posts={chartPosts} />}

            {/* 2-Column: Interaction Mix Donut & Best Day to Post */}
            {reportView === "audience" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <EngagementDonutChart
                likes={report.total_likes}
                comments={report.total_comments}
                shares={report.roi_metrics?.total_social_interactions ? Math.max(0, report.roi_metrics.total_social_interactions - report.total_likes - report.total_comments) : 0}
              />
              <DayOfWeekEngagementChart posts={chartPosts} />
            </div>
            )}

            {/* 30-Day Instagram Account Insights (Advanced Access) */}
            {reportView === "overview" && report.instagram_profile?.connected &&
              ((report.instagram_profile.account_reach_30d || 0) > 0 ||
                (report.instagram_profile.profile_views_30d || 0) > 0 ||
                (report.instagram_profile.website_clicks_30d || 0) > 0 ||
                (report.instagram_profile.accounts_engaged_30d || 0) > 0) && (
                <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-black/[0.06] dark:border-white/[0.06]">
                    <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] tracking-tight flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#0F7B6C] dark:text-[#45B88A]" />
                      <span>Instagram Account Insights (Last 30 Days)</span>
                    </h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 font-semibold">
                      LIVE META API
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: "Accounts Reached", value: report.instagram_profile.account_reach_30d || 0 },
                      { label: "Accounts Engaged", value: report.instagram_profile.accounts_engaged_30d || 0 },
                      { label: "Profile Views", value: report.instagram_profile.profile_views_30d || 0 },
                      { label: "Website Clicks", value: report.instagram_profile.website_clicks_30d || 0 },
                    ].map((metric) => (
                      <div
                        key={metric.label}
                        className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]"
                      >
                        <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0]">
                          {metric.label}
                        </div>
                        <div className="text-xl font-heading font-bold text-[#191919] dark:text-[#F2F0F7] mt-0.5 font-mono">
                          {metric.value.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* Content Format Comparison Bar Cards */}
            {reportView === "audience" && <FormatPerformanceComparison posts={chartPosts} />}

            {/* Competitor Benchmark & Audience Insights (Advanced Access) */}
            {reportView === "audience" && effectiveAgencyId && selectedClientId && token && (
              <div className="space-y-4">
                <CompetitorBenchmarkCard
                  agencyId={effectiveAgencyId}
                  clientId={selectedClientId}
                  token={token}
                  clientFollowers={report.instagram_profile?.followers_count || 0}
                  clientAvgEng={report.engagement_rate_metrics?.avg_engagements_per_post || 0}
                />
                <AudienceInsightsCard
                  agencyId={effectiveAgencyId}
                  clientId={selectedClientId}
                  token={token}
                />
              </div>
            )}
          </div>

          {/* ── SECTION 3: ITEMIZED TRANSPARENT FINANCIAL LEDGER ("THE RECEIPT" FOR THE ₹43k) ── */}
          {reportView === "financials" && <ItemizedFinancialReceipt report={report} />}

          {/* ── SECTION 4: 4 KEY KPI CARDS ── */}
          <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 ${reportView === "overview" ? "" : "hidden print:grid"}`}>
            {/* KPI 1: Contract Quota Fulfillment */}
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-medium uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0]">
                  Retainer Quota SLA
                </span>
                <span
                  className={`p-2 rounded-xl border ${
                    report.quota_fulfillment_rate >= 100
                      ? "bg-[#45B88A]/10 text-emerald-600 dark:text-[#45B88A] border-[#45B88A]/30"
                      : report.quota_fulfillment_rate >= 50
                      ? "bg-[#A78BFA]/10 text-violet-600 dark:text-[#A78BFA] border-[#A78BFA]/30"
                      : "bg-[#E5AA58]/10 text-amber-600 dark:text-[#E5AA58] border-[#E5AA58]/30"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold font-mono text-[#191919] dark:text-[#F2F0F7] tracking-tight">
                    {report.quota_fulfillment_rate}%
                  </span>
                  <span className="text-xs font-mono text-[#6B6A65] dark:text-[#A3A0B0]">fulfilled</span>
                </div>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1 font-mono">
                  {report.deliverables_delivered} of {report.total_scope_quota} items delivered
                  {typeof report.delivered_delta_pct === "number" && (
                    <span className={`ml-1.5 font-bold ${report.delivered_delta_pct >= 0 ? "text-emerald-600 dark:text-[#45B88A]" : "text-rose-500"}`}>
                      ({report.delivered_delta_pct >= 0 ? "+" : ""}{report.delivered_delta_pct}% MoM)
                    </span>
                  )}
                </p>
              </div>

              <div className="w-full h-1.5 rounded-full bg-[#EFEFED] dark:bg-[#101014] overflow-hidden border border-black/[0.06] dark:border-white/[0.04]">
                <div
                  className={`h-full rounded-full transition-[transform,background-color,border-color,color,box-shadow,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] duration-500 ${
                    report.quota_fulfillment_rate >= 100
                      ? "bg-[#45B88A]"
                      : report.quota_fulfillment_rate >= 50
                      ? "bg-[#A78BFA]"
                      : "bg-[#E5AA58]"
                  }`}
                  style={{ width: `${Math.min(100, report.quota_fulfillment_rate)}%` }}
                />
              </div>
            </div>

            {/* KPI 2: Total Content Views / Impressions */}
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-medium uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0]">
                  Total Reach &amp; Views
                </span>
                <span className="p-2 rounded-xl bg-[#69A9D8]/10 text-sky-600 dark:text-[#69A9D8] border border-[#69A9D8]/30">
                  <Eye className="w-4 h-4" />
                </span>
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold font-mono text-[#191919] dark:text-[#F2F0F7] tracking-tight">
                    {report.total_views.toLocaleString()}
                  </span>
                  {typeof report.views_delta_pct === "number" && (
                    <span className={`text-[11px] font-mono font-bold ${report.views_delta_pct >= 0 ? "text-emerald-600 dark:text-[#45B88A]" : "text-rose-500"}`}>
                      {report.views_delta_pct >= 0 ? "+" : ""}{report.views_delta_pct}% MoM
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-1 font-mono">
                  {report.engagement_rate_metrics?.is_live_insights_verified
                    ? "Verified live reach via Meta Insights"
                    : report.total_views > 0
                    ? "Tracked views across deliverables"
                    : "Awaiting live impressions data"}
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-sky-600 dark:text-[#69A9D8] bg-[#69A9D8]/10 border border-[#69A9D8]/30 px-2.5 py-0.5 rounded-md w-fit">
                <TrendingUp className="w-3 h-3" />
                <span>
                  {report.engagement_rate_metrics?.is_live_insights_verified
                    ? "Live Meta Insights API"
                    : "Campaign Telemetry"}
                </span>
              </div>
            </div>

            {/* KPI 3: Total Social Engagement */}
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-medium uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0]">
                  Total Engagement
                </span>
                <span className="p-2 rounded-xl bg-[#E16F7B]/10 text-rose-600 dark:text-[#E16F7B] border border-[#E16F7B]/30">
                  <Heart className="w-4 h-4" />
                </span>
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold font-mono text-[#191919] dark:text-[#F2F0F7] tracking-tight">
                    {(report.engagement_rate_metrics?.total_engagements ?? (report.total_likes + report.total_comments)).toLocaleString()}
                  </span>
                  {typeof report.engagements_delta_pct === "number" && (
                    <span className={`text-[11px] font-mono font-bold ${report.engagements_delta_pct >= 0 ? "text-emerald-600 dark:text-[#45B88A]" : "text-rose-500"}`}>
                      {report.engagements_delta_pct >= 0 ? "+" : ""}{report.engagements_delta_pct}% MoM
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] mt-1">
                  <span className="inline-flex items-center gap-1 text-[#191919] dark:text-[#F2F0F7]">
                    <Heart className="w-3 h-3 text-rose-500 dark:text-[#E16F7B]" /> {report.total_likes.toLocaleString()}
                  </span>
                  <span>&bull;</span>
                  <span className="inline-flex items-center gap-1 text-[#191919] dark:text-[#F2F0F7]">
                    <MessageCircle className="w-3 h-3 text-sky-600 dark:text-[#69A9D8]" /> {report.total_comments.toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-rose-600 dark:text-[#E16F7B] bg-[#E16F7B]/10 border border-[#E16F7B]/30 px-2.5 py-0.5 rounded-md w-fit">
                <Share2 className="w-3 h-3" />
                <span>Verified Interactions</span>
              </div>
            </div>

            {/* KPI 4: Engagement Rate by Reach (ERR) */}
            <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-medium uppercase tracking-wider text-[#6B6A65] dark:text-[#A3A0B0]">
                  Engagement Rate (ERR)
                </span>
                <span className="p-2 rounded-xl bg-[#10B981]/10 text-emerald-600 dark:text-[#10B981] border border-[#10B981]/30">
                  <Sparkles className="w-4 h-4" />
                </span>
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold font-mono text-[#191919] dark:text-[#F2F0F7] tracking-tight">
                    {report.avg_engagement_rate}%
                  </span>
                  <span className="text-xs font-mono text-emerald-600 dark:text-[#10B981] font-semibold">ERR</span>
                </div>
                <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5 font-mono">
                  (Total Engagements &divide; Reach) &times; 100
                </p>
                <div className="text-[11px] font-mono text-[#6B6A65] dark:text-white/50 mt-0.5">
                  ({report.engagement_rate_metrics?.total_engagements ?? (report.total_likes + report.total_comments)} &divide; {(report.engagement_rate_metrics?.total_reach ?? report.total_views).toLocaleString()} reach) &times; 100
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-600 dark:text-[#10B981] bg-[#10B981]/10 border border-[#10B981]/30 px-2.5 py-0.5 rounded-md w-fit">
                <ArrowUpRight className="w-3 h-3" />
                <span>
                  {report.engagement_rate_metrics?.is_live_insights_verified
                    ? "Live Meta Insights Verified"
                    : report.engagement_rate_metrics?.benchmark_status ?? "Awaiting Reach Data"}
                </span>
              </div>

              <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] grid grid-cols-2 gap-2 text-[11px] font-mono">
                <div>
                  <span className="text-[#6B6A65] dark:text-[#A3A0B0] block">By Followers (ERF):</span>
                  <span className="text-[#191919] dark:text-[#F2F0F7] font-semibold">{report.engagement_rate_metrics?.erf_rate ?? 0}%</span>
                </div>
                <div>
                  <span className="text-[#6B6A65] dark:text-[#A3A0B0] block">Avg per Post:</span>
                  <span className="text-[#191919] dark:text-[#F2F0F7] font-semibold">{report.engagement_rate_metrics?.avg_engagements_per_post ?? 0} int/post</span>
                </div>
              </div>
            </div>
          </div>

          {/* ── SECTION 5: CONTENT SHOWCASE (DELIVERABLES VS LIVE SOCIAL FEED) ── */}
          <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] overflow-hidden shadow-xs">
            <div className="p-5 border-b border-black/[0.08] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => setActiveTab("deliverables")}
                    className={`text-sm font-heading font-bold tracking-tight pb-1 border-b-2 transition-colors cursor-pointer ${
                      activeTab === "deliverables"
                        ? "text-[#191919] dark:text-[#F2F0F7] border-[#A78BFA]"
                        : "text-[#6B6A65] dark:text-[#A3A0B0] border-transparent hover:text-[#F2F0F7]"
                    }`}
                  >
                    Contract Deliverables Leaderboard ({report.top_deliverables.length})
                  </button>

                  <button
                    onClick={() => setActiveTab("live_feed")}
                    className={`text-sm font-heading font-bold tracking-tight pb-1 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                      activeTab === "live_feed"
                        ? "text-[#191919] dark:text-[#F2F0F7] border-[#A78BFA]"
                        : "text-[#6B6A65] dark:text-[#A3A0B0] border-transparent hover:text-[#F2F0F7]"
                    }`}
                  >
                    <span>Live Meta Social Feed</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-[#45B88A]/20 text-[#45B88A] text-[11px] font-mono">
                      {report.live_meta_posts?.length || 0}
                    </span>
                  </button>

                  <button
                    onClick={() => setActiveTab("benchmarks")}
                    className={`text-sm font-heading font-bold tracking-tight pb-1 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                      activeTab === "benchmarks"
                        ? "text-[#191919] dark:text-[#F2F0F7] border-[#A78BFA]"
                        : "text-[#6B6A65] dark:text-[#A3A0B0] border-transparent hover:text-[#F2F0F7]"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                    <span>Historical Benchmarks &amp; Outliers</span>
                    {benchmarks && benchmarks.total_posts_analyzed > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-[#A78BFA]/20 text-[#A78BFA] text-[11px] font-mono font-bold">
                        {benchmarks.total_posts_analyzed} Posts
                      </span>
                    )}
                  </button>
                </div>
                <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] mt-1">
                  {activeTab === "deliverables"
                    ? "Ranked by live impressions, audience likes, and comments on Meta"
                    : activeTab === "live_feed"
                    ? "Real-time published feed streamed directly from Instagram and Facebook Graph API nodes"
                    : "Ingested account history, top 10% winning outlier patterns, and AI hook classification"}
                </p>
              </div>

              {/* Platform filter pills, Sort dropdown, and Backfill Action */}
              <div className="flex flex-wrap items-center gap-2.5 print:hidden">
                {activeTab === "benchmarks" && (
                  <button
                    onClick={handleBackfill}
                    disabled={backfilling}
                    className="flex items-center gap-1.5 bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] text-xs font-bold px-3 py-1.5 rounded-lg transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer disabled:opacity-50 shadow-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${backfilling ? "animate-spin" : ""}`} />
                    <span>{backfilling ? "Classifying posts..." : "Run Social Backfill"}</span>
                  </button>
                )}

                {activeTab !== "benchmarks" && (
                  <div className="flex items-center bg-[#F7F6F3] dark:bg-[#101014] p-0.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] text-xs">
                    <button
                      onClick={() => setPlatformFilter("all")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer ${
                        platformFilter === "all"
                          ? "bg-white text-[#191919] font-bold shadow-xs dark:bg-white/[0.08] dark:text-[#F2F0F7]"
                          : "text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#191919] dark:hover:text-[#F2F0F7]"
                      }`}
                    >
                      All
                    </button>
                    <button
                      onClick={() => setPlatformFilter("instagram")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer ${
                        platformFilter === "instagram"
                          ? "bg-[#E16F7B]/15 text-[#E16F7B] font-bold border border-[#E16F7B]/30 shadow-xs"
                          : "text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#E16F7B]"
                      }`}
                    >
                      Instagram ({instagramCount})
                    </button>
                    <button
                      onClick={() => setPlatformFilter("facebook")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer ${
                        platformFilter === "facebook"
                          ? "bg-[#69A9D8]/15 text-[#69A9D8] font-bold border border-[#69A9D8]/30 shadow-xs"
                          : "text-[#6B6A65] dark:text-[#A3A0B0] hover:text-[#69A9D8]"
                      }`}
                    >
                      Facebook ({facebookCount})
                    </button>
                    {linkedinCount > 0 && (
                      <button
                        onClick={() => setPlatformFilter("linkedin")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer ${
                          platformFilter === "linkedin"
                            ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 font-bold border border-sky-500/30 shadow-xs"
                            : "text-[#6B6A65] dark:text-[#A3A0B0] hover:text-sky-600"
                        }`}
                      >
                        LinkedIn ({linkedinCount})
                      </button>
                    )}
                  </div>
                )}

                {activeTab === "deliverables" && (
                  <div className="flex items-center gap-1.5 bg-[#F7F6F3] dark:bg-[#101014] px-2.5 py-1 rounded-lg border border-black/[0.08] dark:border-white/[0.08] text-xs">
                    <ArrowUpDown className="w-3 h-3 text-[#6B6A65] dark:text-[#A3A0B0]" />
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="bg-transparent text-xs text-[#191919] dark:text-[#F2F0F7] font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2383E2]/40 dark:focus-visible:ring-[#A78BFA]/40 cursor-pointer"
                    >
                      <option value="views" className="bg-white dark:bg-[#17171E] text-[#191919] dark:text-white">By Views</option>
                      <option value="likes" className="bg-white dark:bg-[#17171E] text-[#191919] dark:text-white">By Likes</option>
                      <option value="comments" className="bg-white dark:bg-[#17171E] text-[#191919] dark:text-white">By Comments</option>
                      <option value="engagement" className="bg-white dark:bg-[#17171E] text-[#191919] dark:text-white">By Engagement Rate</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* TAB 1: DELIVERABLES LEADERBOARD */}
            {activeTab === "deliverables" && (
              filteredDeliverables.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-[#EFEFED] dark:bg-[#20202A] border border-black/[0.08] dark:border-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0] flex items-center justify-center mx-auto">
                    <Film className="w-5 h-5 text-[#6B6A65] dark:text-[#A3A0B0]" />
                  </div>
                  <p className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">No deliverables matching this filter</p>
                  <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
                    Publish deliverables to Instagram and Facebook to automatically track real-time impressions and engagement.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-black/[0.08] dark:divide-white/[0.06]">
                  {filteredDeliverables.map((item, idx) => {
                    const isVideo = item.deliverable_type?.toLowerCase().includes("video") || item.deliverable_type?.toLowerCase().includes("reel");
                    const platformStr = (item.platform || "").trim().toLowerCase();
                    const isInstagram = platformStr === "instagram";
                    const isFacebook = platformStr === "facebook";
                    const liveUrl = item.live_post_url
                      ? item.live_post_url.startsWith("http")
                        ? item.live_post_url
                        : isFacebook
                        ? `https://www.facebook.com${item.live_post_url.startsWith("/") ? "" : "/"}${item.live_post_url}`
                        : `https://www.instagram.com${item.live_post_url.startsWith("/") ? "" : "/"}${item.live_post_url}`
                      : null;

                    const postEngagementRate = item.views_count > 0
                      ? (((item.likes_count + item.comments_count) / item.views_count) * 100).toFixed(2)
                      : "0.00";

                    return (
                      <div
                        key={item.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F7F6F3] dark:hover:bg-[#20202A]/40 transition-colors"
                      >
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                          {/* Rank Badge */}
                          <div
                            className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                              idx === 0
                                ? "bg-amber-500/15 text-amber-700 border border-amber-500/30 dark:bg-[#E5AA58]/20 dark:text-[#E5AA58] dark:border-[#E5AA58]/40 shadow-xs"
                                : "bg-[#EFEFED] text-[#37352F] border border-black/[0.08] dark:bg-[#20202A] dark:text-[#A3A0B0] dark:border-white/[0.08]"
                            }`}
                          >
                            #{idx + 1}
                          </div>

                          {/* Format icon */}
                          <div className="w-9 h-9 rounded-xl bg-[#EFEFED] border border-black/[0.08] text-[#2383E2] dark:bg-[#20202A] dark:border-white/[0.08] dark:text-[#A78BFA] flex items-center justify-center shrink-0">
                            {isVideo ? <Film className="w-4 h-4 text-[#2383E2] dark:text-[#A78BFA]" /> : <ImageIcon className="w-4 h-4 text-[#2383E2] dark:text-[#A78BFA]" />}
                          </div>

                          {/* Title and tags */}
                          <div className="min-w-0">
                            <Link
                              href={`/deliverables/${item.id}`}
                              className="text-sm font-semibold text-[#191919] hover:text-[#2383E2] dark:text-[#F2F0F7] dark:hover:text-[#A78BFA] truncate block max-w-md group transition-colors"
                            >
                              <span className="group-hover:underline">{item.title}</span>
                            </Link>
                            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                              <span
                                className={`font-mono font-bold uppercase text-[11px] tracking-wider px-2 py-0.5 rounded-md border ${
                                  isInstagram
                                    ? "bg-[#E16F7B]/10 text-[#E16F7B] border-[#E16F7B]/30"
                                    : isFacebook
                                    ? "bg-[#69A9D8]/10 text-[#69A9D8] border-[#69A9D8]/30"
                                    : "bg-[#EFEFED] text-[#6B6A65] border-black/[0.08] dark:bg-[#20202A] dark:text-[#A3A0B0] dark:border-white/[0.08]"
                                }`}
                              >
                                {item.platform}
                              </span>
                              <span className="capitalize text-[#37352F] font-medium bg-[#EFEFED] border border-black/[0.08] dark:text-[#A3A0B0] dark:bg-[#101014] dark:border-white/[0.08] px-2 py-0.5 rounded-md font-mono text-[11px]">
                                {item.deliverable_type}
                              </span>
                              <span className="text-[#6B6A65] dark:text-[#A3A0B0] font-mono text-[11px]">
                                Engagement: <strong className="text-[#2383E2] dark:text-[#A78BFA]">{postEngagementRate}%</strong>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Performance stats row */}
                        <div className="flex items-center gap-4 sm:gap-6 self-end sm:self-auto font-mono">
                          <div className="text-right">
                            <div className="flex items-center gap-1.5 text-[#191919] dark:text-[#F2F0F7] text-xs font-bold justify-end">
                              <Eye className="w-3.5 h-3.5 text-[#0B6E99] dark:text-[#69A9D8]" />
                              <span>{item.views_count.toLocaleString()}</span>
                            </div>
                            <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] font-medium">Views</span>
                          </div>

                          <div className="text-right">
                            <div className="flex items-center gap-1.5 text-[#191919] dark:text-[#F2F0F7] text-xs font-bold justify-end">
                              <Heart className="w-3.5 h-3.5 text-[#E16F7B]" />
                              <span>{item.likes_count.toLocaleString()}</span>
                            </div>
                            <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] font-medium">Likes</span>
                          </div>

                          <div className="text-right">
                            <div className="flex items-center gap-1.5 text-[#191919] dark:text-[#F2F0F7] text-xs font-bold justify-end">
                              <MessageCircle className="w-3.5 h-3.5 text-[#0B6E99] dark:text-[#69A9D8]" />
                              <span>{item.comments_count.toLocaleString()}</span>
                            </div>
                            <span className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] font-medium">Comments</span>
                          </div>

                          {/* Action buttons */}
                          <div className="flex items-center gap-1.5 pl-2 font-sans">
                            {liveUrl ? (
                              <a
                                href={liveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#37352F] hover:text-[#191919] bg-[#FFFFFF] hover:bg-[#F1F1EF] border border-[#E3E2DE] dark:border-white/[0.08] dark:text-[#F2F0F7] dark:bg-white/[0.06] dark:hover:bg-white/[0.1] rounded-lg shadow-2xs transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]"
                              >
                                <span>Live</span>
                                <ExternalLink className="w-3 h-3 text-[#6B6A65] dark:text-[#A3A0B0]" />
                              </a>
                            ) : (
                              <Link
                                href={`/deliverables/${item.id}`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#37352F] hover:text-[#191919] bg-[#FFFFFF] hover:bg-[#F1F1EF] border border-[#E3E2DE] dark:border-white/[0.08] dark:text-[#F2F0F7] dark:bg-white/[0.06] dark:hover:bg-white/[0.1] rounded-lg shadow-2xs transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]"
                              >
                                <span>Inspect</span>
                                <ChevronRight className="w-3 h-3 text-[#6B6A65] dark:text-[#A3A0B0]" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {/* TAB 2: LIVE META SOCIAL FEED */}
            {activeTab === "live_feed" && (
              filteredLivePosts.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-[#EFEFED] dark:bg-[#20202A] border border-black/[0.08] dark:border-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0] flex items-center justify-center mx-auto">
                    <Radio className="w-5 h-5 text-[#6B6A65] dark:text-[#A3A0B0]" />
                  </div>
                  <p className="text-xs font-semibold text-[#191919] dark:text-[#F2F0F7]">No live Meta posts retrieved</p>
                  <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
                    Connect client social accounts or publish posts to view live feed telemetry.
                  </p>
                </div>
              ) : (
                <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredLivePosts.map((post) => {
                    const isInstagram = post.platform === "instagram";
                    const isFacebook = post.platform === "facebook";

                    return (
                      <div
                        key={post.id}
                        className="rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] overflow-hidden flex flex-col justify-between hover:border-white/[0.2] transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group"
                      >
                        {/* Media image or placeholder */}
                        <div className="relative aspect-video w-full bg-white dark:bg-[#17171E] overflow-hidden flex items-center justify-center">
                          {post.media_url ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={post.media_url}
                              alt={post.caption || "Meta Live Post"}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = "none";
                              }}
                            />
                          ) : (
                            <div className="text-center p-4">
                              {post.media_type === "VIDEO" ? (
                                <Film className="w-8 h-8 text-[#A78BFA] mx-auto opacity-40" />
                              ) : (
                                <ImageIcon className="w-8 h-8 text-[#69A9D8] mx-auto opacity-40" />
                              )}
                              <span className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] block mt-1">
                                {post.media_type || "Post"}
                              </span>
                            </div>
                          )}

                          {/* Platform badge */}
                          <div className="absolute top-2.5 left-2.5">
                            <span
                              className={`text-[11px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                                isInstagram
                                  ? "bg-[#E16F7B] text-white border-[#E16F7B]/50 shadow-xs"
                                  : isFacebook
                                  ? "bg-[#69A9D8] text-white border-[#69A9D8]/50 shadow-xs"
                                  : "bg-[#EFEFED] dark:bg-[#20202A] text-[#6B6A65] dark:text-[#A3A0B0] border-black/[0.08] dark:border-white/[0.08]"
                              }`}
                            >
                              {post.platform}
                            </span>
                          </div>

                          {/* Match badge */}
                          {post.is_deliverable_match && (
                            <div className="absolute top-2.5 right-2.5">
                              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-[#45B88A] text-[#101014] shadow-xs inline-flex items-center gap-1">
                                <CheckCheck className="w-3 h-3" />
                                Breiva Asset
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Content & Metrics */}
                        <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                          <div className="space-y-1.5">
                            {post.deliverable_title && (
                              <p className="text-xs font-bold text-[#45B88A] line-clamp-1">
                                {post.deliverable_title}
                              </p>
                            )}
                            <p className="text-xs text-[#191919] dark:text-[#F2F0F7] line-clamp-3 leading-relaxed">
                              {post.caption || "No caption text"}
                            </p>
                          </div>

                          <div className="pt-2 border-t border-black/[0.08] dark:border-white/[0.04] flex items-center justify-between text-xs font-mono">
                            <div className="flex items-center gap-2.5">
                              <span className="inline-flex items-center gap-1 text-[#191919] dark:text-[#F2F0F7]" title="Likes">
                                <Heart className="w-3 h-3 text-[#E16F7B]" />
                                <span>{post.likes_count}</span>
                              </span>
                              <span className="inline-flex items-center gap-1 text-[#191919] dark:text-[#F2F0F7]" title="Comments">
                                <MessageCircle className="w-3 h-3 text-[#69A9D8]" />
                                <span>{post.comments_count}</span>
                              </span>
                              {((post.reach_count ?? 0) > 0 || (post.views_count ?? 0) > 0) && (
                                <span className="inline-flex items-center gap-1 text-[#69A9D8]" title="Live Meta Reach">
                                  <Eye className="w-3 h-3 text-[#69A9D8]" />
                                  <span>{post.reach_count || post.views_count}</span>
                                </span>
                              )}
                            </div>

                            <a
                              href={post.permalink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-sans font-semibold text-[#A78BFA] hover:text-[#B69BFF] inline-flex items-center gap-1 transition-colors"
                            >
                              <span>Open</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {/* TAB 3: HISTORICAL BENCHMARKS & TOP OUTLIERS (NEMOTRON AI) */}
            {activeTab === "benchmarks" && (
              <div className="p-5 space-y-6">
                {backfillMessage && (
                  <div className="p-3.5 bg-[#A78BFA]/10 border border-[#A78BFA]/30 rounded-xl text-xs text-[#191919] dark:text-[#F2F0F7] flex items-center justify-between animate-fadeIn">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#A78BFA] shrink-0" />
                      <span>{backfillMessage}</span>
                    </div>
                  </div>
                )}

                {/* 4 Summary Benchmark Metric Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]">
                    <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Posts Analyzed</div>
                    <div className="text-xl font-bold font-heading text-[#191919] dark:text-[#F2F0F7] mt-1">
                      {benchmarks?.total_posts_analyzed || 0}
                    </div>
                    <div className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">
                      {benchmarks?.date_range_days ? `${benchmarks.date_range_days}-day historical depth` : "Lifetime connected feed"}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]">
                    <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Baseline Interaction Rate</div>
                    <div className="text-xl font-bold font-heading text-[#45B88A] mt-1">
                      {benchmarks?.baseline_engagement_rate ? `${benchmarks.baseline_engagement_rate}%` : "0.0%"}
                    </div>
                    <div className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">Average across all past posts</div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]">
                    <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Dominant Winning Format</div>
                    <div className="text-xl font-bold font-heading text-[#A78BFA] mt-1">
                      {benchmarks?.dominant_winning_format || "REEL"}
                    </div>
                    <div className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">Highest engagement delivery</div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08]">
                    <div className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] uppercase tracking-wider">Top Outlier Multiplier</div>
                    <div className="text-xl font-bold font-heading text-[#E5AA58] mt-1">
                      {benchmarks?.outlier_multiplier_ceiling ? `${benchmarks.outlier_multiplier_ceiling}x` : "1.0x"}
                    </div>
                    <div className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] mt-0.5">Above baseline performance</div>
                  </div>
                </div>

                {/* Top 10% Winning Outliers Showcase */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] flex items-center gap-2">
                        <Award className="w-4 h-4 text-[#E5AA58]" />
                        <span>Top 10% Winning Outlier Posts</span>
                      </h4>
                      <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0]">
                        Posts driving 2x–5x baseline interaction. Hook framework &amp; psychological archetype classified automatically by Breiva AI.
                      </p>
                    </div>
                    <span className="text-xs font-mono text-[#A78BFA] bg-[#A78BFA]/10 border border-[#A78BFA]/30 px-2.5 py-1 rounded-lg self-start sm:self-auto font-bold">
                      {benchmarks?.top_winning_outliers?.length || 0} Outliers Identified
                    </span>
                  </div>

                  {(!benchmarks?.top_winning_outliers || benchmarks.top_winning_outliers.length === 0) ? (
                    <div className="p-8 text-center text-xs text-[#6B6A65] dark:text-[#A3A0B0] bg-[#F7F6F3] dark:bg-[#101014] rounded-xl border border-black/[0.08] dark:border-white/[0.08]">
                      No outlier posts computed yet. Click &quot;Run Social Backfill&quot; to ingest and classify posts automatically.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {benchmarks.top_winning_outliers.map((outlier, idx) => (
                        <div
                          key={outlier.id || idx}
                          className="p-4 rounded-xl bg-[#F7F6F3] dark:bg-[#101014] border border-black/[0.08] dark:border-white/[0.08] hover:border-[#A78BFA]/40 transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] flex flex-col justify-between gap-3 group"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded text-[11px] font-mono uppercase font-bold bg-[#A78BFA]/15 text-[#A78BFA] border border-[#A78BFA]/30">
                                  {outlier.deliverable_format}
                                </span>
                                <span className="text-[11px] font-mono text-[#6B6A65] dark:text-[#A3A0B0] capitalize">
                                  {outlier.platform}
                                </span>
                              </div>
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold font-mono bg-[#E5AA58]/20 text-[#E5AA58] border border-[#E5AA58]/40 shadow-xs">
                                🔥 {outlier.outlier_multiplier}x Baseline
                              </span>
                            </div>

                            {/* Hook & Archetype Badge */}
                            <div className="p-3 rounded-lg bg-white dark:bg-[#17171E] border border-black/[0.06] dark:border-white/[0.06] space-y-1.5">
                              <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A78BFA]">
                                <Sparkles className="w-3 h-3 text-[#A78BFA]" />
                                <span className="font-semibold">{outlier.hook_archetype}</span>
                              </div>
                              <p className="text-xs text-[#191919] dark:text-[#F2F0F7] font-semibold leading-relaxed">
                                &ldquo;{outlier.extracted_hook}&rdquo;
                              </p>
                            </div>

                            {/* Caption snippet */}
                            <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] line-clamp-2 leading-relaxed">
                              {outlier.caption_snippet}
                            </p>
                          </div>

                          {/* Stats footer */}
                          <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between text-xs font-mono">
                            <div className="flex items-center gap-3 text-[#6B6A65] dark:text-[#A3A0B0]">
                              <span className="flex items-center gap-1 text-[#191919] dark:text-[#F2F0F7]" title="Likes">
                                <Heart className="w-3 h-3 text-[#E16F7B]" />
                                <span>{outlier.likes}</span>
                              </span>
                              <span className="flex items-center gap-1 text-[#191919] dark:text-[#F2F0F7]" title="Comments">
                                <MessageCircle className="w-3 h-3 text-[#69A9D8]" />
                                <span>{outlier.comments}</span>
                              </span>
                              {outlier.views > 0 && (
                                <span className="flex items-center gap-1 text-[#45B88A]" title="Views">
                                  <Eye className="w-3 h-3" />
                                  <span>{outlier.views}</span>
                                </span>
                              )}
                              <span className="text-[#A78BFA] font-bold">
                                {outlier.engagement_rate}% ER
                              </span>
                            </div>
                            {outlier.permalink && (
                              <a
                                href={outlier.permalink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] text-[#A78BFA] hover:underline flex items-center gap-1"
                              >
                                View Post <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Format Win-Rate Matrix Table */}
                {benchmarks && benchmarks.format_benchmarks.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7] flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-[#A78BFA]" />
                      <span>Format Win-Rate &amp; Historical Distribution</span>
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#F7F6F3] dark:bg-[#101014]">
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="bg-white dark:bg-[#17171E] border-b border-black/[0.08] dark:border-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0] uppercase text-[11px]">
                          <tr>
                            <th className="p-3">Format</th>
                            <th className="p-3">Sample Volume</th>
                            <th className="p-3">Avg Likes</th>
                            <th className="p-3">Avg Comments</th>
                            <th className="p-3">Avg Reach / Views</th>
                            <th className="p-3">Avg Interaction Rate</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {benchmarks.format_benchmarks.map((fmt, i) => (
                            <tr key={i} className="hover:bg-white/[0.02]">
                              <td className="p-3 font-bold text-[#191919] dark:text-[#F2F0F7] flex items-center gap-2">
                                <span className="uppercase">{fmt.deliverable_format}</span>
                                {fmt.is_dominant_format && (
                                  <span className="px-1.5 py-0.2 bg-[#A78BFA]/20 text-[#A78BFA] text-[11px] rounded font-mono font-bold">
                                    Winning Format
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-[#6B6A65] dark:text-[#A3A0B0]">{fmt.total_posts} ({fmt.share_of_volume_pct}%)</td>
                              <td className="p-3 text-[#191919] dark:text-[#F2F0F7]">{fmt.avg_likes}</td>
                              <td className="p-3 text-[#191919] dark:text-[#F2F0F7]">{fmt.avg_comments}</td>
                              <td className="p-3 text-[#191919] dark:text-[#F2F0F7]">{fmt.avg_reach || fmt.avg_views || "N/A"}</td>
                              <td className="p-3">
                                <span className="text-[#45B88A] font-bold">{fmt.avg_engagement_rate}%</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Continuous Loop to Campaign Studio Banner */}
                <div className="p-4 rounded-xl bg-gradient-to-r from-[#A78BFA]/10 to-[#69A9D8]/10 border border-[#A78BFA]/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#191919] dark:text-[#F2F0F7]">
                      <Sparkles className="w-4 h-4 text-[#A78BFA]" />
                      <span>Continuous Loop to Campaign Studio Active</span>
                    </div>
                    <p className="text-[11px] text-[#6B6A65] dark:text-[#A3A0B0] max-w-xl leading-relaxed">
                      These {benchmarks?.total_posts_analyzed || 0} historical posts and winning hook archetypes are automatically ingested by the Historical Performance Agent and passed into Campaign Studio AI when generating 30-day plans.
                    </p>
                  </div>
                  <Link
                    href={`/campaigns?clientId=${selectedClientId}`}
                    className="px-3.5 py-2 bg-[#A78BFA] hover:bg-[#B69BFF] text-[#101014] text-xs font-bold rounded-xl transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shrink-0 flex items-center gap-1.5 shadow-xs"
                  >
                    <span>Open in Campaign Studio</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Empty State: No clients in Agency */}
      {!loadingClients && clients.length === 0 && (
        <div className="surface-card rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#EFEFED] dark:bg-[#20202A] border border-black/[0.08] dark:border-white/[0.08] text-[#6B6A65] dark:text-[#A3A0B0] flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-heading font-bold text-[#191919] dark:text-[#F2F0F7]">No Clients Found</h3>
          <p className="text-xs text-[#6B6A65] dark:text-[#A3A0B0] max-w-sm mx-auto">
            Add your agency clients and define monthly retainer contracts to start auditing deliverables and generating performance reports.
          </p>
          <Link
            href="/clients"
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#A78BFA] text-[#101014] text-xs font-bold rounded-xl shadow-xs hover:bg-[#B69BFF] transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
          >
            Go to Clients Workspace
          </Link>
        </div>
      )}
    </main>
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-[#6B6A65] dark:text-[#A3A0B0]">Loading performance reports...</div>
      }
    >
      <ReportsContent />
    </Suspense>
  );
}
