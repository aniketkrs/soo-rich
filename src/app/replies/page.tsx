"use client";

import { useState, useEffect, useCallback } from "react";
import { FounderShell } from "@/components/FounderShell";
import { ActorBadge } from "@/components/Badge";
import { TOUCHPOINT_LABELS, type TouchpointId } from "@/lib/domain/catalog";
import { formatShortDate } from "@/lib/utils";
import { Check, AlertTriangle } from "lucide-react";

interface ReplyItem {
  id: string;
  leadId: string;
  leadName: string;
  channel: string;
  text: string;
  language: string;
  touchpoint: TouchpointId;
  sentiment: string;
  reorderLikelihood: number;
  isStop: boolean;
  isDeliveryDelay: boolean;
  isComplaint: boolean;
  draftReply: string;
  draftStatus: string;
  aiReason: string;
  isSeed: boolean;
  createdAt: string;
}

export default function RepliesPage() {
  const [replies, setReplies] = useState<ReplyItem[]>([]);
  const [tpFilter, setTpFilter] = useState("all");
  const [sentFilter, setSentFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const res = await fetch(
      `/api/replies?touchpoint=${encodeURIComponent(tpFilter)}&sentiment=${encodeURIComponent(sentFilter)}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const j = await res.json();
      setReplies(j.replies || []);
    }
    setLoading(false);
  }, [tpFilter, sentFilter]);

  useEffect(() => {
    load();
  }, [load]);

  async function updateDraft(id: string, status: "approved" | "closed") {
    await fetch(`/api/replies/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draftStatus: status }),
    });
    await load();
  }

  return (
    <FounderShell wide>
      <div className="space-y-6">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <ActorBadge actor="ai" label="AI tags touchpoints · human approves replies" />
            <span className="rounded-full border border-[#E07A68]/40 bg-[#E07A68]/14 px-2.5 py-0.5 font-mono text-[10px] text-[#F2A799]">
              Problem reply pauses nurture &amp; holds reorder
            </span>
          </div>
          <h1 className="font-serif text-4xl sm:text-[44px] leading-[1.06] text-[#FFF6E7]">Replies Inbox</h1>
          <p className="text-sm text-[#CBC6DE]">
            Every customer reply across English, Hindi, and Hinglish — tagged by touchpoint, sentiment, and reorder likelihood. Negative replies and delivery delays pause marketing automatically until closed. Late delivery outranks reminders.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {["all", ...(Object.keys(TOUCHPOINT_LABELS) as TouchpointId[])].map((tp) => (
            <button
              key={tp}
              type="button"
              onClick={() => setTpFilter(tp)}
              className={`rounded-full border px-3 py-1.5 text-xs cursor-pointer transition ${
                tpFilter === tp
                  ? "border-[#B8A7D9]/50 bg-[#B8A7D9]/18 text-[#FFF6E7]"
                  : "border-[#F4E8D6]/10 bg-[#191637] text-[#CBC6DE]"
              }`}
            >
              {tp === "all" ? "All touchpoints" : TOUCHPOINT_LABELS[tp as TouchpointId]}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          {["all", "negative", "neutral", "positive"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSentFilter(s)}
              className={`rounded-full border px-3 py-1 text-xs cursor-pointer ${
                sentFilter === s
                  ? "border-[#F3CD87]/50 bg-[#F3CD87]/18 text-[#FFF6E7]"
                  : "border-[#F4E8D6]/10 text-[#BBB6D4]"
              }`}
            >
              {s === "all" ? "All sentiment" : s}
            </button>
          ))}
        </div>

        {loading && <div className="text-sm text-[#BBB6D4]">Loading replies…</div>}

        <div className="space-y-3">
          {replies.map((r) => (
            <div
              key={r.id}
              className={`rounded-2xl p-5 space-y-3 border ${
                !r.isSeed && (r.isComplaint || r.isDeliveryDelay)
                  ? "bg-[#201622] border-[#E07A68]/65"
                  : "card-night border-[#F4E8D6]/12"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-sm text-[#FFF6E7]">{r.leadName}</span>
                  {r.isSeed ? (
                    <span className="rounded-full border border-[#F4E8D6]/18 bg-[#FFF6E7]/8 px-2 py-0.5 font-mono text-[9px] uppercase text-[#B6B1CE]">Simulated</span>
                  ) : (
                    <span className="rounded-full border border-[#9FD1BC]/40 bg-[#9FD1BC]/18 px-2 py-0.5 font-mono text-[9px] uppercase text-[#BCE5D4]">Live</span>
                  )}
                  <span className="rounded-full bg-[#B8A7D9]/16 text-[#D2C6EA] border border-[#B8A7D9]/35 px-2.5 py-0.5 text-[11px]">
                    {TOUCHPOINT_LABELS[r.touchpoint] ?? r.touchpoint}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] ${
                      r.sentiment === "positive"
                        ? "bg-[#9FD1BC]/16 text-[#BCE5D4]"
                        : r.sentiment === "negative"
                          ? "bg-[#E07A68]/18 text-[#F2A799]"
                          : "bg-[#FFF6E7]/10 text-[#C9BAA9]"
                    }`}
                  >
                    {r.sentiment}
                  </span>
                  <span className="font-mono text-[11px] text-[#BBB6D4]">
                    Reorder {r.reorderLikelihood}%
                  </span>
                  {r.isComplaint && (
                    <span className="rounded-full border border-[#E07A68]/50 bg-[#E07A68]/20 text-[#F2A799] px-2.5 py-0.5 font-mono text-[10px]">
                      Nurture paused · Reorder on hold
                    </span>
                  )}
                  {r.isDeliveryDelay && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#E07A68]/50 bg-[#E07A68]/18 text-[#F2A799] px-2.5 py-0.5 text-[11px]">
                      <AlertTriangle className="h-3 w-3" /> Delivery delay · outranks reminder
                    </span>
                  )}
                  {r.isStop && (
                    <span className="rounded-full border border-[#F3CD87]/45 bg-[#F3CD87]/16 text-[#F8D89B] px-2.5 py-0.5 font-mono text-[10px]">
                      Opted out · STOP honored
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-[#B4AECA]">
                  {r.channel} preview · {r.language.toUpperCase()} · {formatShortDate(r.createdAt)}
                </span>
              </div>

              <p className="font-serif text-xl sm:text-2xl text-[#FFF6E7] leading-snug">&ldquo;{r.text}&rdquo;</p>

              <div className="rounded-xl border border-[#F4E8D6]/10 bg-[#0F0D27] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between text-[#BBB6D4]">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#F8D89B]">
                    Drafted safe reply {r.draftStatus === "pending" ? "· pending founder approval" : ""}
                  </span>
                  <span className="font-mono text-[10px]">{r.draftStatus}</span>
                </div>
                <p className="text-[#EDE3D6]">{r.draftReply}</p>
                <div className="text-[11px] text-[#B4AECA]">Reason: {r.aiReason}</div>
              </div>

              {r.draftStatus === "pending" && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => updateDraft(r.id, "approved")}
                    className="min-h-[40px] inline-flex items-center gap-1 rounded-full bg-[#9FD1BC] px-4 py-1.5 text-xs font-semibold text-[#1B1530] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve &amp; send draft (local preview)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDraft(r.id, "closed")}
                    className="min-h-[40px] rounded-full border border-[#F4E8D6]/18 px-4 py-1.5 text-xs text-[#DDD9EE] cursor-pointer"
                  >
                    Close ticket (unpause marketing)
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </FounderShell>
  );
}
