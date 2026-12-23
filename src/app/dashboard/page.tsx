"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { FounderShell } from "@/components/FounderShell";
import { PrecedenceLadder } from "@/components/PrecedenceLadder";
import { LiveCountersBar, type LiveMetrics } from "@/components/LiveCountersBar";
import { ActorBadge, FlagPill, RouteBadge } from "@/components/Badge";
import { ARCHETYPES, PRODUCTS, type ArchetypeId, type ProductId } from "@/lib/domain/catalog";
import { formatShortDate } from "@/lib/utils";
import {
  Search,
  Check,
  Edit3,
  XCircle,
  ExternalLink,
  RefreshCw,
  ShoppingBag,
  FastForward,
  Sparkles,
  Package,
} from "lucide-react";

interface LeadRow {
  id: string;
  publicToken: string;
  name: string;
  email: string;
  city: string | null;
  pincode: string | null;
  language: string;
  archetype: ArchetypeId;
  sleepScore: number;
  intentScore: number;
  confidence: number;
  reasons: string[];
  flags: string[];
  route: string;
  routeReason: string;
  bestFirstProduct: ProductId;
  becameBuyer: boolean;
  needsHumanReview: boolean;
  marketingPaused: boolean;
  aiPending: boolean;
  aiMode: string;
  promptVersion: string;
  isSeed: boolean;
  isSpam: boolean;
  openAnswer?: string;
  deletedAt: string | null;
  journeyStage: string;
  referralCount: number;
  createdAt: string;
  pendingMessage: {
    id: string;
    kind: string;
    subject: string | null;
    body: string;
    claimCheckPassed: boolean;
    claimCheckReason: string;
  } | null;
}

export default function DashboardPage() {
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [metrics, setMetrics] = useState<LiveMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<LeadRow | null>(null);
  const [liveAlert, setLiveAlert] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [feedbackReason, setFeedbackReason] = useState("");
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchAll = useCallback(async () => {
    const [lRes, mRes] = await Promise.all([
      fetch(`/api/leads?filter=${encodeURIComponent(filter)}&q=${encodeURIComponent(search)}`, {
        cache: "no-store",
      }),
      fetch("/api/metrics", { cache: "no-store" }),
    ]);
    if (lRes.ok) {
      const lj = await lRes.json();
      setLeads(lj.leads || []);
      setSelected(s=>s ? lj.leads.find((l:LeadRow)=>l.id===s.id)??null:null);
    }
    if (mRes.ok) {
      const mj = await mRes.json();
      setMetrics(mj);
    }
    setLoading(false);
  }, [filter, search]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll, refreshKey]);

  // Real-time Server-Sent Events stream!
  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onmessage = (ev) => {
      try {
        const payload = JSON.parse(ev.data) as {
          type: string;
          event?: { eventType: string; summary: string };
        };
        if(payload.type==="connected")setRefreshKey(k=>k+1);
        if (payload.type === "event" && payload.event) {
          setRefreshKey(k=>k+1);
          if (
            ["lead_created", "lead_merged", "reply_received", "high_intent_alert", "distress_alert"].includes(
              payload.event.eventType
            )
          ) {
            setLiveAlert(payload.event.summary);
            setTimeout(() => setLiveAlert(null), 9000);
          }
        }
      } catch {}
    };
    return () => es.close();
  }, []);

  async function decideMessage(messageId: string, decision: "approved" | "edited_approved" | "rejected") {
    setBusy(true);
    const res = await fetch(`/api/messages/${messageId}/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        editedBody: decision === "edited_approved" ? editBody : undefined,
        reason: feedbackReason.trim() || (decision === "approved" ? "Approved without edits" : "Updated voice"),
      }),
    });
    setBusy(false);
    if (!res.ok) {setLiveAlert((await res.json()).error);return}
    if (res.ok) {
      setEditingMsgId(null);
      setFeedbackReason("");
      setSelected(null);
      setLiveAlert(`Saved "${decision.replaceAll("_", " ")}" to Loop 1 feedback memory.`);
      setRefreshKey((k) => k + 1);
    }
  }

  async function toggleBuyer(lead: LeadRow) {
    setBusy(true);
    await fetch(`/api/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ becameBuyer: !lead.becameBuyer }),
    });
    setBusy(false);
    setRefreshKey((k) => k + 1);
    setSelected((s) => (s && s.id === lead.id ? { ...s, becameBuyer: !lead.becameBuyer } : s));
  }

  async function toggleStock(sku: ProductId) {
    if (!metrics) return;
    const next = !(metrics.stockState[sku] ?? true);
    await fetch("/api/config/stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: sku, inStock: next }),
    });
    setRefreshKey((k) => k + 1);
  }

  async function retryAi(leadId:string){
    setBusy(true);
    try {
      const r=await fetch("/api/leads/"+leadId+"/retry-ai",{method:"POST"});
      const result=await r.json();
      setLiveAlert(result.ok?"Read updated by local AI.":result.error);
      setRefreshKey(k=>k+1);
    }finally{setBusy(false)}
  }

  async function quickFastForward(leadId: string, stage: string) {
    setBusy(true);
    const res = await fetch(`/api/leads/${leadId}/fast-forward`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage }),
    });
    const j = await res.json();
    setBusy(false);
    setLiveAlert(j.error || j.summary || `Moved lead to ${stage}`);
    setRefreshKey((k) => k + 1);
  }

  return (
    <FounderShell wide>
      <div className="space-y-6">
        {/* Live Toast Banner */}
        {liveAlert && (
          <div role="status" className="sticky top-4 z-30 rounded-2xl border border-[#F3CD87]/50 bg-[#2C2560] px-4 py-3 flex items-center justify-between gap-3 text-sm text-[#FFF6E7] shadow-xl">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#F8D89B] shrink-0" />
              <span>{liveAlert}</span>
            </div>
            <button
              type="button"
              onClick={() => setLiveAlert(null)}
              className="text-xs text-[#F8D89B] hover:underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#BCE5D4]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9FD1BC] animate-pulse" />
              This Mac only · email &amp; WhatsApp are local previews · no real dispatch
            </div>
            <h1 className="font-serif text-4xl sm:text-[44px] leading-[1.06] text-[#FFF6E7]">Founder Dashboard</h1>
            <p className="text-sm text-[#CBC6DE]">
              Local sign-ups appear above the 120 simulated profiles. Approve messages here before they reach the local inbox.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/connections" className="min-h-[40px] inline-flex items-center rounded-full border border-[#F4E8D6]/18 px-4 py-2 text-xs text-[#DDD9EE] hover:border-[#F3CD87]/45">
              AI connections
            </Link>
            <button
              type="button"
              onClick={() => setRefreshKey((k) => k + 1)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-full border border-[#F4E8D6]/18 px-3.5 py-2 text-xs text-[#DDD9EE] hover:border-[#F3CD87]/40 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {/* Qualified waitlist definition + Local isolated stats */}
        {metrics?.localStats && (
          <div className="rounded-2xl border border-[#F3CD87]/30 bg-[#191637] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono font-semibold uppercase tracking-[0.1em] text-[#F8D89B]">
                This Mac only · isolated from simulated data
              </span>
              <span className="text-[#CBC6DE]">
                Qualified waitlist = all 4 saved: score done + valid contact + consent + own words. Raw count ≠ qualified.
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="rounded-xl border border-[#F4E8D6]/10 bg-[#0F0D27] px-3.5 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#BBB6D4]">Local sign-ups</div>
                <div className="font-mono text-xl font-semibold text-[#FFF6E7] mt-0.5">{metrics.localStats.leads}</div>
                <div className="text-[11px] text-[#A7A1C0]">from {metrics.localStats.completions} completed checks</div>
              </div>
              <div className="rounded-xl border border-[#F4E8D6]/10 bg-[#0F0D27] px-3.5 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#BBB6D4]">High intent (local)</div>
                <div className="font-mono text-xl font-semibold text-[#F8D89B] mt-0.5">{metrics.localStats.high}</div>
                <div className="text-[11px] text-[#A7A1C0]">suggestion only · human gated</div>
              </div>
              <div className="rounded-xl border border-[#F4E8D6]/10 bg-[#0F0D27] px-3.5 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#BBB6D4]">Welcome opened</div>
                <div className="font-mono text-xl font-semibold text-[#D2C6EA] mt-0.5">{metrics.localStats.opens}</div>
                <div className="text-[11px] text-[#A7A1C0]">local preview activity</div>
              </div>
              <div className="rounded-xl border border-[#F4E8D6]/10 bg-[#0F0D27] px-3.5 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#BBB6D4]">Night 2 use</div>
                <div className="font-mono text-xl font-semibold text-[#BCE5D4] mt-0.5">
                  {metrics.localStats.checkIns ? `${metrics.localStats.night2}/${metrics.localStats.checkIns}` : "—"}
                </div>
                <div className="text-[11px] text-[#A7A1C0]">
                  {metrics.localStats.checkIns ? "check-in replies" : "no replies yet"}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#A7A1C0]">
            Combined totals below include 120 simulated profiles &amp; synthetic test labels (illustrations only — not real founding members)
          </div>
          <LiveCountersBar audience="founder" refreshKey={refreshKey} initialMetrics={metrics} />
        </div>

        {/* System Health + Cost Cap + Stock Switches */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 card-night rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div>
              <div className="text-[#BBB6D4]">Estimated API budget used / cap</div>
              <div className="font-mono text-base text-[#FFF6E7] mt-0.5">
                ${metrics?.aiSpentTodayUsd.toFixed(4) ?? "0.0000"}{" "}
                <span className="text-[#B4AECA]">/ ${metrics?.aiDailyBudgetUsd.toFixed(2) ?? "2.00"}</span>
              </div>
              <div className="text-[11px] text-[#B6B1CE]">
                Reserved per lead ·  <span className="font-mono">${metrics?.costPerLeadUsd.toFixed(5) ?? "0.00000"}</span>
              </div>
            </div>
            <div>
              <div className="text-[#BBB6D4]">Pending approvals</div>
              <div className="font-mono text-base text-[#F8D89B] mt-0.5">
                {metrics?.pendingApprovals ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-[#BBB6D4]">Review queue</div>
              <Link href="/queue" className="font-mono text-base text-[#F2A799] mt-0.5 block hover:underline">
                {metrics?.openReviewQueue ?? "—"} open →
              </Link>
            </div>
            <div>
              <div className="text-[#BBB6D4]">Active mode</div>
              <div className="font-mono text-[11px] text-[#BCE5D4] mt-1">
                DB: {metrics?.dbBackend ?? "…"} · AI: {metrics?.aiProvider ?? (metrics?.liveAiConfigured ? "live" : "fallback")} · Email: local inbox
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 card-night rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs text-[#DDD9EE] font-medium">
              <Package className="h-3.5 w-3.5 text-[#F3CD87]" />
              Stock guard (toggle to test out-of-stock reorder)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(PRODUCTS) as ProductId[]).map((sku) => {
                const inStock = metrics?.stockState?.[sku] ?? true;
                return (
                  <button
                    key={sku}
                    type="button"
                    onClick={() => toggleStock(sku)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] transition cursor-pointer ${
                      inStock
                        ? "border-[#9FD1BC]/35 bg-[#9FD1BC]/10 text-[#BCE5D4]"
                        : "border-[#E07A68]/45 bg-[#E07A68]/14 text-[#F2A799]"
                    }`}
                  >
                    {PRODUCTS[sku].name.replace("Pre-bed ", "").replace("Chocolate ", "")}: {inStock ? "In stock" : "Out of stock"}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "all", label: "All leads" },
              { id: "real", label: "Local sign-ups" },
              { id: "pending", label: "Needs approval" },
              { id: "founding", label: "Founding tester" },
              { id: "review", label: "Review / Safety" },
              { id: "buyers", label: "Buyers" },
              { id: "ai_pending", label: "AI pending" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-3 py-1.5 text-xs border transition cursor-pointer ${
                  filter === f.id
                    ? "border-[#F3CD87]/50 bg-[#F3CD87]/18 text-[#FFF6E7]"
                    : "border-[#F4E8D6]/10 bg-[#191637] text-[#CBC6DE] hover:text-[#FFF6E7]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="h-3.5 w-3.5 text-[#B6B1CE] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, city, flag…"
              className="w-full rounded-full border border-[#F4E8D6]/12 bg-[#12102C] pl-8 pr-3 py-1.5 text-xs text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/60"
            />
          </div>
        </div>

        {/* Main Split: Table + Drawer */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={`${selected ? "lg:col-span-7" : "lg:col-span-12"} card-night rounded-3xl overflow-hidden`}>
            <div className="lead-list overflow-x-auto">
              <table aria-label="Waitlist leads" className="w-full text-left text-xs">
                <thead className="border-b border-[#F4E8D6]/10 bg-[#12102C] text-[#BBB6D4]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Lead</th>
                    <th className="px-3 py-3 font-medium">Intent</th>
                    <th className="px-3 py-3 font-medium">Archetype</th>
                    <th className="px-3 py-3 font-medium">Route</th>
                    <th className="px-3 py-3 font-medium">Flags</th>
                    <th className="px-4 py-3 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4E8D6]/6">
                  {loading && (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-[#BBB6D4]">
                        Loading leads…
                      </td>
                    </tr>
                  )}
                  {!loading && leads.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-[#BBB6D4]">
                        No leads match this filter yet.
                      </td>
                    </tr>
                  )}
                  {leads.map((l) => {
                    const isSel = selected?.id === l.id;
                    return (
                      <tr
                        key={l.id}
                        tabIndex={0} id={"row-"+l.id} aria-selected={isSel}
                        onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.currentTarget.click()}}}
                        onClick={() => {
                          setSelected(l);
                          setFeedbackReason("");
                          if(window.innerWidth<1024)requestAnimationFrame(()=>document.getElementById("lead-detail")?.scrollIntoView({block:"start"}));
                          setEditingMsgId(null);
                          setEditBody(l.pendingMessage?.body ?? "");
                        }}
                        className={`cursor-pointer transition ${
                          isSel ? "bg-[#F3CD87]/10" : "hover:bg-[#FFF6E7]/4"
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-[#FFF6E7]">{l.name}</span>
                            {l.isSeed ? (
                              <span className="rounded-full border border-[#F4E8D6]/18 bg-[#FFF6E7]/8 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#B6B1CE]">
                                Simulated
                              </span>
                            ) : (
                              <span className="rounded-full border border-[#9FD1BC]/40 bg-[#9FD1BC]/18 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#BCE5D4]">
                                Live
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#B6B1CE] mt-0.5">
                            {l.city || "—"} · {l.language.toUpperCase()} · {formatShortDate(l.createdAt)}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="score-ring" style={{background:"conic-gradient(#f3cd87 "+l.intentScore+"%,#353056 0)"}}><b>{l.intentScore}</b></div>
                          <div className="font-mono text-[10px] text-[#B6B1CE]">
                            {(l.confidence * 100).toFixed(0)}% conf
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[#DDD9EE]">
                          {ARCHETYPES[l.archetype]?.name ?? l.archetype}
                        </td>
                        <td className="px-3 py-3">
                          <RouteBadge route={l.route} />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[180px]">
                            {l.flags.slice(0, 2).map((f) => (
                              <FlagPill key={f} flag={f} />
                            ))}
                            {l.flags.length > 2 && (
                              <span className="text-[10px] text-[#B6B1CE]">+{l.flags.length - 2}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-col items-end gap-1">
                            {l.pendingMessage && (
                              <span className="rounded-full border border-[#F3CD87]/40 bg-[#F3CD87]/18 text-[#F8D89B] px-2 py-0.5 font-mono text-[10px]">
                                Pending approval
                              </span>
                            )}
                            {l.marketingPaused && (
                              <span className="rounded-full border border-[#E07A68]/45 bg-[#E07A68]/18 text-[#F2A799] px-2 py-0.5 font-mono text-[10px]">
                                Paused
                              </span>
                            )}
                            {l.becameBuyer && (
                              <span className="rounded-full border border-[#9FD1BC]/45 bg-[#9FD1BC]/18 text-[#BCE5D4] px-2 py-0.5 font-mono text-[10px]">
                                Buyer (demo) ✓
                              </span>
                            )}
                            {l.aiPending && (
                              <span className="rounded-full border border-[#E07A68]/40 bg-[#E07A68]/18 text-[#F2A799] px-2 py-0.5 font-mono text-[10px]">
                                AI pending
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detail & Approval Drawer */}
          {selected && (
            <div id="lead-detail" className="lg:col-span-5 card-night rounded-3xl p-5 space-y-4 lg:sticky lg:top-20 max-lg:order-first scroll-mt-20">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-serif text-2xl text-[#FFF6E7]">{selected.name}</h2>
                    {!selected.isSeed && (
                      <span className="rounded-full bg-[#9FD1BC]/20 text-[#BCE5D4] px-2 py-0.5 text-[10px]">LIVE</span>
                    )}
                  </div>
                  <p className="text-xs text-[#BBB6D4]">
                    {selected.email} · {selected.city} {selected.pincode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setSelected(null); requestAnimationFrame(()=>document.getElementById("row-"+selected.id)?.focus()) }}
                  className="text-xs text-[#B6B1CE] hover:text-[#FFF6E7] cursor-pointer"
                >
                  Close
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <RouteBadge route={selected.route} short={false} />
                <ActorBadge actor={selected.aiMode === "live_llm" ? "ai" : "rule"} label={`${selected.aiMode} · ${selected.promptVersion}`} />
              </div>

              {selected.openAnswer && (
                <div className="rounded-2xl bg-[#0F0D27] border border-[#B8A7D9]/35 p-3.5 space-y-1.5 text-xs">
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#D2C6EA]">
                    Concern verbatim (own words · never re-asked)
                  </div>
                  <p className="text-[#EDE3D6] leading-relaxed">&ldquo;{selected.openAnswer}&rdquo;</p>
                </div>
              )}

              <div className="rounded-2xl bg-[#12102C] border border-[#F4E8D6]/10 p-3.5 space-y-2 text-xs">
                <div className="text-[#D2C6EA] font-medium">Reasons (quoting lead&apos;s words)</div>
                <ul className="space-y-1 text-[#EDE3D6]">
                  {selected.reasons.map((r, i) => (
                    <li className="px-3 py-2 rounded-xl border border-[#B8A7D9]/25 bg-[#B8A7D9]/10" key={i}>{r}</li>
                  ))}
                </ul>
                <div className="text-[11px] text-[#B6B1CE] pt-1 border-t border-[#F4E8D6]/8">
                  Route rationale: {selected.routeReason}
                </div>
              </div>

              {/* Drafted message waiting for founder approval */}
              {selected.pendingMessage && (
                <div className="rounded-2xl border border-[#F3CD87]/50 bg-[#231E3E] p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#F8D89B]">
                      Human gate · {selected.pendingMessage.kind.replaceAll("_", " ")}
                    </span>
                    <span className={selected.pendingMessage.claimCheckPassed ? "text-[#BCE5D4] font-mono text-[10px]" : "text-[#F2A799] font-mono text-[10px]"}>
                      {selected.pendingMessage.claimCheckPassed ? "Claims OK" : "Blocked claim"}
                    </span>
                  </div>
                  <p className="font-serif italic text-base text-[#F8D89B] leading-snug">
                    &ldquo;The score suggests who might try it. You still decide what leaves the queue.&rdquo;
                  </p>

                  {editingMsgId === selected.pendingMessage.id ? (
                    <textarea
                      rows={4}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full rounded-xl border border-[#F4E8D6]/18 bg-[#0C0A21] p-2.5 text-xs text-[#FFF6E7]"
                    />
                  ) : (
                    <p className="text-[#EDE3D6] whitespace-pre-wrap leading-relaxed">
                      {selected.pendingMessage.body}
                    </p>
                  )}

                  <input
                    value={feedbackReason}
                    onChange={(e) => setFeedbackReason(e.target.value)}
                    placeholder="Reason for this decision…"
                    className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0C0A21] px-3 py-1.5 text-xs text-[#FFF6E7] placeholder:text-[#A59EBE]"
                  />

                  <div className="flex flex-wrap gap-2">
                    {editingMsgId === selected.pendingMessage.id ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => decideMessage(selected.pendingMessage!.id, "edited_approved")}
                        className="inline-flex items-center gap-1 rounded-full bg-[#F3CD87] px-3 py-1.5 font-semibold text-[#0C0A21] cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" /> Save edit &amp; approve
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => decideMessage(selected.pendingMessage!.id, "approved")}
                          className="inline-flex items-center gap-1 rounded-full bg-[#9FD1BC] px-3 py-1.5 font-semibold text-[#0C0A21] cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(selected.pendingMessage!.id);
                            setEditBody(selected.pendingMessage!.body);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-[#F3CD87]/45 px-3 py-1.5 text-[#F8D89B] cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => decideMessage(selected.pendingMessage!.id, "rejected")}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E07A68]/45 px-3 py-1.5 text-[#F2A799] cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Distinct Buyer Outcome Box (kept separate from Approval!) */}
              <div className="rounded-2xl border border-[#9FD1BC]/40 bg-[#132222] p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#BCE5D4]">
                    First order outcome · separate from approval
                  </span>
                  <span className="rounded-full border border-[#F3CD87]/40 bg-[#F3CD87]/14 px-2 py-0.5 font-mono text-[9px] text-[#F8D89B]">
                    DEMO
                  </span>
                </div>
                <p className="text-[11px] text-[#D7E6E0] leading-relaxed">
                  Message approval feeds draft wording (Loop 1). Marking a buyer tests intent cut-offs (Loop 2). Kept distinct.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleBuyer(selected)}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-full border border-[#9FD1BC]/55 bg-[#9FD1BC]/16 px-3 py-1.5 font-medium text-[#BCE5D4] hover:bg-[#9FD1BC]/24 cursor-pointer"
                >
                  <ShoppingBag className="h-3.5 w-3.5" /> {selected.becameBuyer ? "Unmark buyer (demo)" : "Mark buyer (demo) — record first order"}
                </button>
              </div>

              {/* Holdout honest note (founder only!) */}
              <div className="rounded-xl border border-[#B8A7D9]/35 bg-[#1C1736] px-3.5 py-2.5 text-[11px] text-[#D2C6EA] leading-relaxed">
                <span className="font-mono font-semibold text-[#D2C6EA]">Experiment holdout (founder only):</span>{" "}
                10% holdout group gets no Night 2 reminder. The word &ldquo;holdout&rdquo; never appears on user screens.
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <Link
                  href={`/result/${selected.publicToken}`}
                  className="min-h-[38px] inline-flex items-center gap-1 rounded-full border border-[#F4E8D6]/18 px-3 py-1.5 text-[#FFF6E7] hover:border-[#F3CD87]/45"
                >
                  Open full journey <ExternalLink className="h-3 w-3" />
                </Link>
                {["launch_day","night_2","week_1","reorder"].map(stage=><button key={stage} disabled={busy||selected.marketingPaused} onClick={()=>quickFastForward(selected.id,stage)} className="min-h-[38px] inline-flex items-center gap-1 rounded-full border border-[#F3CD87]/40 px-3 py-1.5 text-[#F8D89B] disabled:opacity-50"><FastForward size={14}/> {stage.replaceAll("_"," ")}</button>)}
                {selected.aiPending && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => retryAi(selected.id)}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-full border border-[#B8A7D9]/40 px-3 py-1.5 text-[#D2C6EA] cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" /> Retry AI
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <PrecedenceLadder />
      </div>
    </FounderShell>
  );
}
