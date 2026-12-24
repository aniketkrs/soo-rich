"use client";

import { useEffect, useState } from "react";
import { Users, Sparkles, MailOpen, Share2, CheckCircle2 } from "lucide-react";

export interface LiveMetrics {
  leadsToday: number;
  localStats:{leads:number;completions:number;high:number;opens:number;night2:number;checkIns:number};
  totalLeads: number;
  realLeads: number;
  seedLeads: number;
  highIntentPct: number | null;
  emailsOpened: number;
  totalReferrals: number;
  aiVsFounderAgreementPct: number;
  pendingApprovals: number;
  openReviewQueue: number;
  unreadComplaints: number;
  aiSpentTodayUsd: number;
  aiDailyBudgetUsd: number;
  costPerLeadUsd: number;
  aiPendingCount: number;
  quizCompletions: number;
  thresholds: { foundingMinScore: number; nurtureMinScore: number; confidenceMin: number };
  stockState: Record<string, boolean>;
  dbBackend: string;
  liveAiConfigured: boolean;
  aiProvider?: string;
  liveEmailConfigured: boolean;
  whatsappMode: string;
}

export function LiveCountersBar({
  compact = false,
  refreshKey = 0,
  initialMetrics,
}: {
  compact?: boolean;
  refreshKey?: number;
  initialMetrics?: LiveMetrics | null;
}) {
  const [metrics, setMetrics] = useState<LiveMetrics | null>(initialMetrics ?? null);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch("/api/metrics", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (active && d) setMetrics(d);
        })
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refreshKey]);

  const items = [
    {
      label: "Leads today",
      value: metrics ? String(metrics.leadsToday) : "—",
      icon: Users,
      accent: "text-[#FFF6E7]",
    },
    {
      label: "High intent",
      value: metrics?.highIntentPct != null ? `${metrics.highIntentPct}%` : "—",
      icon: Sparkles,
      accent: "text-[#F8D89B]",
    },
    {
      label: "Emails opened",
      value: metrics ? String(metrics.emailsOpened) : "—",
      icon: MailOpen,
      accent: "text-[#BCE5D4]",
    },
    {
      label: "Referrals",
      value: metrics ? String(metrics.totalReferrals) : "—",
      icon: Share2,
      accent: "text-[#D2C6EA]",
    },
    {
      label: "Agreement · test set",
      value: metrics ? `${metrics.aiVsFounderAgreementPct}%` : "—",
      icon: CheckCircle2,
      accent: "text-[#9FD1BC]",
    },
  ];

  return (
    <div
      className={
        compact
          ? "grid grid-cols-2 sm:grid-cols-5 gap-2"
          : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
      }
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.label}
            className="rounded-2xl border border-[#F4E8D6]/10 bg-[#191637]/85 px-3.5 py-3 flex items-center gap-3"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFF6E7]/5 border border-[#F4E8D6]/10">
              <Icon className={`h-4 w-4 ${item.accent}`} />
            </div>
            <div className="min-w-0">
              <div className={`font-mono text-lg font-semibold leading-none ${item.accent}`}>
                {item.value}
              </div>
              <div className="text-[11px] text-[#BBB6D4] mt-1">
                {item.label}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
