"use client";

import { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/AppShell";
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
    <AppShell wide>
      <div className="space-y-6">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2">
            <ActorBadge actor="ai" label="AI tags touchpoints & drafts safe answers" />
          </div>
          <h1 className="font-serif text-4xl text-[#FFF6E7]">Replies Inbox</h1>
          <p className="text-sm text-[#CBC6DE]">
            Every customer reply across English, Hindi, and Hinglish — tagged by touchpoint, sentiment, and reorder likelihood. Negative replies and delivery delays pause marketing automatically until closed.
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
            <div key={r.id} className="card-night rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-sm text-[#FFF6E7]">{r.leadName}</span>
                  {r.isSeed && <span className="rounded bg-[#FFF6E7]/8 px-1.5 py-0.5 text-[9px] uppercase text-[#B6B1CE]">Seed</span>}
                  <span className="rounded-full bg-[#B8A7D9]/16 text-[#D2C6EA] border border-[#B8A7D9]/30 px-2 py-0.5 text-[11px]">
                    {TOUCHPOINT_LABELS[r.touchpoint] ?? r.touchpoint}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] ${
                      r.sentiment === "positive"
                        ? "bg-[#9FD1BC]/16 text-[#BCE5D4]"
                        : r.sentiment === "negative"
                          ? "bg-[#E07A68]/16 text-[#F2A799]"
                          : "bg-[#FFF6E7]/10 text-[#C9BAA9]"
                    }`}
                  >
                    {r.sentiment}
                  </span>
                  <span className="font-mono text-[11px] text-[#BBB6D4]">
                    Reorder {r.reorderLikelihood}%
                  </span>
                  {r.isDeliveryDelay && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E07A68]/18 text-[#F2A799] px-2 py-0.5 text-[11px]">
                      <AlertTriangle className="h-3 w-3" /> Delivery delay escalated
                    </span>
                  )}
                  {r.isStop && (
                    <span className="rounded-full bg-[#E07A68]/18 text-[#F2A799] px-2 py-0.5 text-[11px]">
                      STOP honored
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-[#B4AECA]">
                  {r.channel} · {r.language.toUpperCase()} · {formatShortDate(r.createdAt)}
                </span>
              </div>

              <p className="text-sm text-[#EDE3D6]">&ldquo;{r.text}&rdquo;</p>

              <div className="rounded-xl border border-[#F4E8D6]/10 bg-[#12102C] p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between text-[#BBB6D4]">
                  <span>Drafted safe reply</span>
                  <span className="font-mono text-[10px]">{r.draftStatus}</span>
                </div>
                <p className="text-[#DDD9EE]">{r.draftReply}</p>
                <div className="text-[11px] text-[#B4AECA]">Reason: {r.aiReason}</div>
              </div>

              {r.draftStatus === "pending" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => updateDraft(r.id, "approved")}
                    className="inline-flex items-center gap-1 rounded-full bg-[#9FD1BC] px-3 py-1.5 text-xs font-semibold text-[#0C0A21] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve &amp; send draft
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDraft(r.id, "closed")}
                    className="rounded-full border border-[#F4E8D6]/16 px-3 py-1.5 text-xs text-[#DDD9EE] cursor-pointer"
                  >
                    Close ticket (unpause marketing)
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
