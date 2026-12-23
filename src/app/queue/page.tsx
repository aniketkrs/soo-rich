"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { FlagPill, RouteBadge } from "@/components/Badge";
import { Check, ExternalLink, ShieldAlert } from "lucide-react";

interface QueueItem {
  id: string;
  publicToken: string;
  name: string;
  email: string;
  openAnswer: string;
  intentScore: number;
  confidence: number;
  route: string;
  routeReason: string;
  flags: string[];
  marketingPaused: boolean;
  resolvedAt: string | null;
  humanReviewNote: string | null;
  isSeed: boolean;
}

export default function QueuePage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [noteById, setNoteById] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch("/api/leads?filter=review", { cache: "no-store" });
    if (res.ok) {
      const j = await res.json();
      setItems(j.leads || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function resolveLead(id: string, overrideRoute?: string, unpause = false) {
    await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        needsHumanReview: false,
        resolvedBy: "Kanav",
        humanReviewNote: noteById[id] || "Reviewed safely by human.",
        route: overrideRoute,
        marketingPaused: unpause ? false : undefined,
      }),
    });
    await load();
  }

  return (
    <AppShell wide>
      <div className="space-y-6">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs text-[#F2A799]">
            <ShieldAlert className="h-4 w-4" /> Safety, low confidence (&lt;0.6), distress, abuse &amp; commercial leads
          </div>
          <h1 className="font-serif text-4xl text-[#FFF6E7]">Human Review Queue</h1>
          <p className="text-sm text-[#CBC6DE]">
            None of these are auto-routed or sent marketing pushes. A human reads the quote and decides every next step.
          </p>
        </div>

        {loading && <div className="text-sm text-[#BBB6D4]">Loading queue…</div>}
        {!loading && items.length === 0 && (
          <div className="card-night rounded-3xl p-10 text-center text-sm text-[#BCE5D4]">
            Queue is clear! Every safety and low-confidence case has been reviewed.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => (
            <div key={item.id} className="card-night rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-serif text-2xl text-[#FFF6E7]">{item.name}</span>
                    {item.isSeed && (
                      <span className="rounded bg-[#FFF6E7]/8 px-1.5 py-0.5 text-[9px] uppercase text-[#B6B1CE]">Seed</span>
                    )}
                  </div>
                  <div className="text-xs text-[#B6B1CE]">
                    Intent <span className="font-mono text-[#F8D89B]">{item.intentScore}</span> · Conf{" "}
                    <span className="font-mono">{(item.confidence * 100).toFixed(0)}%</span>
                  </div>
                </div>
                <RouteBadge route={item.route} />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {item.flags.map((f) => (
                  <FlagPill key={f} flag={f} />
                ))}
              </div>

              <blockquote className="rounded-xl border border-[#F4E8D6]/10 bg-[#12102C] p-3 text-xs text-[#EDE3D6] leading-relaxed">
                &ldquo;{item.openAnswer || "(empty answer)"}&rdquo;
              </blockquote>

              <p className="text-xs text-[#BBB6D4]">{item.routeReason}</p>

              <input
                value={noteById[item.id] ?? ""}
                onChange={(e) => setNoteById((prev) => ({ ...prev, [item.id]: e.target.value }))}
                placeholder="Human review note…"
                className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0C0A21] px-3 py-1.5 text-xs text-[#FFF6E7] placeholder:text-[#A59EBE]"
              />

              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => resolveLead(item.id, undefined, false)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#9FD1BC] px-3 py-1.5 font-semibold text-[#0C0A21] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" /> Close safely (keep paused)
                </button>
                {item.route==="human_review" && (
                  <button
                    type="button"
                    onClick={() => resolveLead(item.id, "archetype_nurture", true)}
                    className="rounded-full border border-[#F3CD87]/40 px-3 py-1.5 text-[#F8D89B] cursor-pointer"
                  >
                    Move to nurture
                  </button>
                )}
                <Link
                  href={`/result/${item.publicToken}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[#F4E8D6]/16 px-3 py-1.5 text-[#DDD9EE]"
                >
                  Journey <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
