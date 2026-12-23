"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Copy,
  Check,
  Download,
  FastForward,
  MessageCircle,
  Mail,
  Trash2,
  ShieldAlert,
  PhoneCall,
  ShoppingBag,
  Send,
  ExternalLink,
  RefreshCw,
  ArrowRight,
  Clock,
} from "lucide-react";
import {
  ARCHETYPES,
  INDIA_HELPLINES,
  PRODUCTS,
  type ArchetypeId,
  type ProductId,
} from "@/lib/domain/catalog";
import { getNight2ReminderTime } from "@/lib/domain/rules";
import { ActorBadge, FlagPill, RouteBadge } from "./Badge";
import { formatShortDate } from "@/lib/utils";

interface LeadDetailPayload {
  lead: {
    id: string;
    publicToken: string;
    referralCode: string;
    referralCount: number;
    waitlistPosition: number;
    name: string;
    email: string;
    phone: string | null;
    city: string | null;
    pincode: string | null;
    bedtime: string;
    language: string;
    sleepScore: number;
    primaryConcern: string;
    archetype: ArchetypeId;
    archetypeDetail: string;
    openAnswer: string;
    mergedCount: number;
    intentScore: number;
    confidence: number;
    reasons: string[];
    buyerSignals: string[];
    bestFirstProduct: ProductId;
    bestProductReason: string;
    flags: string[];
    route: string;
    routeReason: string;
    needsHumanReview: boolean;
    emailConsent: boolean;
    doubleOptInConfirmed: boolean;
    whatsappOptIn: boolean;
    marketingPaused: boolean;
    pauseReason: string | null;
    unsubscribedAt: string | null;
    deletedAt: string | null;
    journeyStage: string;
    simulatedDay: number;
    servingsRemaining: number;
    orderOutOfStock: boolean;
    becameBuyer: boolean;
    aiPending: boolean;
    aiMode: string;
    promptVersion: string;
    followUpQuestion?: string | null;
    createdAt: string;
  };
  audit?: Array<{id:string;action:string;actor:string;promptVersion:string;inputSummary:string;outputJson:unknown}>;
  messages: Array<{
    id: string;
    channel: string;
    kind: string;
    subject: string | null;
    body: string;
    whatsappUrl: string | null;
    whatsappMode: string | null;
    approvalStatus: string;
    deliveryStatus: string;
    deliveryNote: string | null;
    claimCheckPassed: boolean;
    claimCheckReason: string;
    scheduledFor: string | null;
    sentAt: string | null;
    createdAt: string;
  }>;
  replies: Array<{
    id: string;
    channel: string;
    text: string;
    touchpoint: string;
    sentiment: string;
    reorderLikelihood: number;
    draftReply: string;
    aiReason: string;
    createdAt: string;
  }>;
  events: Array<{
    id: number;
    eventType: string;
    actor: string;
    summary: string;
    promptVersion: string | null;
    createdAt: string;
  }>;
  stockState: Record<string, boolean>;
  origin: string;
}

const STAGES = [
  { key: "launch_day", label: "Launch day", day: 1, hint: "Double-opt-in invite" },
  { key: "night_2", label: "Night 2", day: 2, hint: "45 min before bedtime" },
  { key: "week_1", label: "Week 1", day: 7, hint: "One-tap check-in" },
  { key: "reorder", label: "Reorder time", day: 26, hint: "Checks stock first" },
] as const;

const QUICK_REPLIES = [
  "Fudge taste mast tha! Definitely ordering again.",
  "Box arrived slightly melted in Gurgaon afternoon heat.",
  "Order still not delivered after 5 days, tracking stuck.",
  "Should I store the fudge box in the fridge?",
  "STOP, band karo messages.",
];

export function ResultExperience({ token }: { token: string }) {
  const [data, setData] = useState<LeadDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [showEmailPreview, setShowEmailPreview] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/leads/by-token/${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setError("We could not find this sleep check result.");
        setLoading(false);
        return;
      }
      const json = (await res.json()) as LeadDetailPayload;
      setData(json);
      setLoading(false);
    } catch {
      setError("Could not load result. Please refresh.");
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
    const id=setInterval(load,4000);return ()=>clearInterval(id);
  }, [load]);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  }

  async function handleFastForward(stage: string, forceOutOfStock = false) {
    if (!data) return;
    setBusyAction(stage);
    const res = await fetch(`/api/leads/${data.lead.id}/fast-forward`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage, outOfStock: forceOutOfStock }),
    });
    const json = await res.json();
    setBusyAction(null);
    if (res.ok) {
      flash(json.summary || `Jumped to ${stage.replaceAll("_", " ")}.`);
      await load();
    } else {
      flash(json.error || "Could not fast-forward.");
    }
  }

  async function handleSendReply(textToSend?: string) {
    if (!data) return;
    const text = (textToSend ?? replyText).trim();
    if (!text) return;
    setBusyAction("reply");
    const res = await fetch(`/api/leads/${data.lead.id}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, channel: "whatsapp" }),
    });
    const json = await res.json();
    setBusyAction(null);
    if (res.ok) {
      setReplyText("");
      flash(json.summary || "Reply logged, tagged, and sent to Replies inbox.");
      await load();
    } else {
      flash(json.error || "Could not save reply.");
    }
  }

  async function handleMarkBuyer() {
    if (!data) return;
    setBusyAction("buyer");
    const res = await fetch(`/api/leads/${data.lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ becameBuyer: !data.lead.becameBuyer }),
    });
    setBusyAction(null);
    if (res.ok) {
      flash(!data.lead.becameBuyer ? "Marked as buyer (demo) — now feeds Loop 2 thresholds!" : "Buyer flag removed.");
      await load();
    }
  }

  async function handleDeleteData() {
    if (!data) return;
    setBusyAction("delete");
    const res = await fetch(`/api/leads/${data.lead.id}`, { method: "DELETE" });
    setBusyAction(null);
    if (res.ok) {
      setConfirmDelete(false);
      window.location.assign("/?deleted=1");
    }
  }

  if (loading) {
    return (
      <div className="py-24 text-center space-y-3">
        <div className="mx-auto h-8 w-8 rounded-full border-2 border-[#F3CD87] border-t-transparent animate-spin" />
        <p className="text-sm text-[#CBC6DE]">Reading your note &amp; preparing your card…</p>
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="card-night rounded-3xl p-10 text-center space-y-4">
        <h1 className="font-serif text-3xl text-[#FFF6E7]">{error ?? "Not found"}</h1>
        <Link href="/" className="inline-flex items-center gap-2 rounded-full bg-[#F3CD87] px-5 py-2.5 text-sm font-semibold text-[#0C0A21]">
          Take the sleep check <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const { lead, messages, replies, events } = data;
  const arch = ARCHETYPES[lead.archetype] ?? ARCHETYPES.overthinker;
  const prod = PRODUCTS[lead.bestFirstProduct] ?? PRODUCTS["chocolate-fudge"];
  const isDistress = lead.route === "distress_helpline" || lead.flags.includes("self_harm_distress");
  const isSafety = lead.route === "safety_care" || isDistress;
  const refUrl = `${data.origin}/?ref=${lead.referralCode}`;
  const night2Time = getNight2ReminderTime(lead.bedtime);
  const waMsg = !lead.marketingPaused && lead.whatsappOptIn ? messages.find((m) => m.whatsappUrl && m.deliveryStatus==="preview_only"):undefined;
  const resultEmail = messages.find((m) => ["result_email","safety_care","distress_helpline"].includes(m.kind));
  const isStockOut = data.stockState[lead.bestFirstProduct] === false || lead.orderOutOfStock;

  return (
    <div className="space-y-8">
      {toast && (
        <div role="status" className="fixed bottom-5 right-5 left-5 ml-auto z-50 max-w-sm rounded-2xl border border-[#F3CD87]/45 bg-[#1F1814] px-4 py-3 text-sm text-[#FFF6E7] shadow-2xl">
          {toast}
        </div>
      )}

      {/* Distress / Helpline banner (zero product push!) */}
      {isDistress && (
        <div className="rounded-3xl border border-[#E07A68]/50 bg-[#E07A68]/12 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <PhoneCall className="h-5 w-5 text-[#F2A799] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-serif text-2xl text-[#FFF6E7]">
                We care about you — support is here right now
              </h2>
              <p className="text-sm text-[#F2CFC8] leading-relaxed">
                All marketing has stopped. This demo flags your note locally and cannot call anyone. You deserve support. If you are in immediate danger, contact local emergency services now or reach out to someone nearby.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {INDIA_HELPLINES.map((h) => (
              <div key={h.number} className="rounded-2xl border border-[#E07A68]/30 bg-[#1A1210] p-3.5">
                <div className="text-xs text-[#F2CFC8]">{h.name}</div>
                <div className="font-mono text-lg font-semibold text-[#FFF6E7] mt-1"><a href="tel:+9114416?oai_link_source=model_response_hotline">{h.number}</a></div>
                {h.alt && <div className="font-mono text-xs text-[#CBC6DE]">{h.alt}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Safety care banner (no product push!) */}
      {!isDistress && isSafety && (
        <div className="rounded-3xl border border-[#E07A68]/40 bg-[#E07A68]/10 p-5 flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-[#F2A799] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h2 className="font-serif text-xl text-[#FFF6E7]">Holding off on any product push</h2>
            <p className="text-sm text-[#E5CBC5] leading-relaxed">
              Soo Rich is evening confectionery, not medicine, and cannot diagnose or treat any condition. Please check with your doctor before trying new food products alongside health conditions, allergies, pregnancy, or medicines. Your note is flagged for local review.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {lead.flags.map((f) => (
                <FlagPill key={f} flag={f} />
              ))}
            </div>
          </div>
        </div>
      )}

      {lead.deletedAt && (
        <div className="rounded-2xl border border-[#9FD1BC]/35 bg-[#9FD1BC]/10 px-4 py-3 text-sm text-[#BCE5D4]">
          This profile was redacted on {formatShortDate(lead.deletedAt)} per your DPDP data-deletion request.
        </div>
      )}

      {/* Top Grid: Result Summary + Auto-Generated Shareable Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 card-night rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <RouteBadge route={lead.route} short={false} />
            <ActorBadge actor={lead.aiMode === "live_llm" ? "ai" : "rule"} label={lead.aiMode === "live_llm" ? `Live AI · ${lead.promptVersion}` : `Rule fallback · ${lead.promptVersion}`} />
            {lead.mergedCount > 0 && (
              <span className="rounded-full border border-[#F3CD87]/30 bg-[#F3CD87]/12 px-2.5 py-0.5 text-[11px] text-[#F8D89B]">
                Merged {lead.mergedCount} repeat signup{lead.mergedCount > 1 ? "s" : ""}
              </span>
            )}
            {lead.aiPending && (
              <span className="rounded-full border border-[#E07A68]/35 bg-[#E07A68]/12 px-2.5 py-0.5 text-[11px] text-[#F2A799]">
                AI pending retry
              </span>
            )}
          </div>

          <div>
            <div className="text-xs uppercase tracking-[0.18em] text-[#F3CD87]">
              {arch.badgeSymbol} Hi {lead.name.split(" ")[0]}, your sleep check result
            </div>
            <h1 className="font-serif text-4xl sm:text-5xl text-[#FFF6E7] mt-1 leading-[1.08]">
              {arch.name}
            </h1>
            <p className="font-serif italic text-xl text-[#DDD9EE] mt-1">&ldquo;{arch.tagline}&rdquo;</p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C] p-3.5">
              <div className="text-[11px] text-[#BBB6D4]">Sleep score</div>
              <div className="font-mono text-2xl font-semibold text-[#FFF6E7] mt-0.5">{lead.sleepScore}</div>
              <div className="text-[10px] text-[#B4AECA]">via rules</div>
            </div>
            <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C] p-3.5">
              <div className="text-[11px] text-[#BBB6D4]">Intent read</div>
              <div className="font-mono text-2xl font-semibold text-[#F8D89B] mt-0.5">{lead.intentScore}</div>
              <div className="text-[10px] text-[#B4AECA]">conf {(lead.confidence * 100).toFixed(0)}%</div>
            </div>
            <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C] p-3.5">
              <div className="text-[11px] text-[#BBB6D4]">Place in line</div>
              <div className="font-mono text-2xl font-semibold text-[#BCE5D4] mt-0.5">#{lead.waitlistPosition}</div>
              <div className="text-[10px] text-[#B4AECA]">{lead.referralCount} friend{lead.referralCount === 1 ? "" : "s"} joined</div>
            </div>
          </div>

          {/* Quoted reasons */}
          <div className="space-y-2 rounded-2xl border border-[#B8A7D9]/25 bg-[#B8A7D9]/7 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#D2C6EA]">What we read from your own words</span>
              <span className="text-[11px] font-mono text-[#BBB6D4]">{lead.language.toUpperCase()}</span>
            </div>
            <ul className="space-y-1.5 text-sm text-[#EDE3D6]">
              {lead.reasons.map((r, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-[#F3CD87]">•</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
            {lead.followUpQuestion && (
              <div className="mt-2 rounded-xl border border-[#F3CD87]/30 bg-[#191637] p-3 text-xs text-[#F8D89B]">
                Follow-up question: {lead.followUpQuestion}
              </div>
            )}
          </div>

          {/* Best first product (hidden when safety hold / distress!) */}
          {!isSafety && !lead.marketingPaused && lead.route!=="city_waitlist" ? (
            <div className="rounded-2xl border border-[#F4E8D6]/12 bg-[#12102C] p-4 flex items-start gap-4">
              <span
                className="h-11 w-11 rounded-2xl shrink-0 border border-[#F4E8D6]/20"
                style={{ background: prod.swatchHex }}
              />
              <div className="space-y-1">
                <div className="text-[11px] uppercase tracking-[0.14em] text-[#9FD1BC]">
                  Best first ritual match
                </div>
                <div className="font-serif text-2xl text-[#FFF6E7]">{prod.name}</div>
                <p className="text-sm text-[#DDD9EE]">&ldquo;{prod.ritualLine}&rdquo;</p>
                <p className="text-xs text-[#B6B1CE]">{lead.bestProductReason}</p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C] p-4 text-xs text-[#CBC6DE]">
              Product suggestions are on hold.
            </div>
          )}

          {/* Action links */}
          <div className="flex flex-wrap gap-2.5 pt-1">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-full bg-[#F3CD87] px-4 py-2 text-xs font-semibold text-[#0C0A21] hover:bg-[#E2B588] transition"
            >
              Watch yourself on Founder Dashboard <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleMarkBuyer}
              disabled={busyAction === "buyer"}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition cursor-pointer ${
                lead.becameBuyer
                  ? "border-[#9FD1BC]/50 bg-[#9FD1BC]/18 text-[#BCE5D4]"
                  : "border-[#F4E8D6]/18 text-[#DDD9EE] hover:border-[#F3CD87]/50"
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              {lead.becameBuyer ? "Marked buyer (demo)" : "Mark as buyer (demo · Loop 2)"}
            </button>
          </div>
        </div>

        {/* Shareable Archetype Card (Auto-generated PNG) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="card-night rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-medium text-[#DDD9EE]">Your shareable archetype card</span>
              <span className="text-[11px] font-mono text-[#B6B1CE]">PNG · auto-generated</span>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/card/${encodeURIComponent(lead.publicToken)}`}
              alt={arch.name+" card"}
              className="w-full rounded-2xl border border-[#F4E8D6]/12 bg-[#12102C]"
            />
            <div className="flex gap-2">
              <a
                href={`/api/card/${encodeURIComponent(lead.publicToken)}`}
                download={`soorich-${lead.archetype}.png`}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full border border-[#F4E8D6]/18 px-4 py-2 text-xs font-medium text-[#FFF6E7] hover:border-[#F3CD87]/50 transition"
              >
                <Download className="h-3.5 w-3.5" /> Story PNG
              </a>
              <a className="text-xs self-center text-[#F3CD87]" href={"/api/card/"+lead.publicToken+"?wide=1"} download="sleep-preview.png">Wide PNG</a>
              <button type="button" onClick={() => {
                  navigator.clipboard?.writeText(refUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[#FFF6E7]/10 px-4 py-2 text-xs font-medium text-[#FFF6E7] hover:bg-[#FFF6E7]/16 transition cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#9FD1BC]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied link" : "Copy referral"}
              </button>
            </div>
          </div>

          {/* Referral Box */}
          <div className="card-night rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#F8D89B]">Move up the waitlist</span>
              <span className="font-mono text-xs text-[#BCE5D4]">Position #{lead.waitlistPosition}</span>
            </div>
            <p className="text-xs text-[#BBB6D4]">
              Every friend who completes the check via your link jumps you up 5 spots.
            </p>
            <div className="rounded-xl border border-[#F4E8D6]/12 bg-[#0F0D27] px-3 py-2 font-mono text-xs text-[#DDD9EE] truncate">
              {refUrl}
            </div>
          </div>

          {/* Email + WhatsApp Delivery Cards */}
          <div className="card-night rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#FFF6E7]">
              <Mail className="h-4 w-4 text-[#F3CD87]" />
              Result email &amp; consent
            </div>
            {resultEmail ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between text-[#CBC6DE]">
                  <span>{resultEmail.subject}</span>
                  <span className="font-mono text-[10px] rounded-full border border-[#F4E8D6]/15 px-2 py-0.5 text-[#BCE5D4]">
                    {resultEmail.deliveryStatus}
                  </span>
                </div>
                <p className="text-[11px] text-[#B6B1CE]">{resultEmail.deliveryNote}</p>
                <button
                  type="button"
                  onClick={()=>{if(!showEmailPreview)void fetch("/api/open/"+resultEmail.id,{method:"POST"});setShowEmailPreview(showEmailPreview ? null : resultEmail.id)}}
                  className="text-[#F3CD87] hover:underline underline-offset-4 cursor-pointer"
                >
                  {showEmailPreview ? "Close local inbox" : "Open local inbox →"}
                </button>
                {showEmailPreview && (
                  <iframe title="Local welcome email" src={"/api/inbox/"+resultEmail.id} className="w-full rounded-xl border border-white/10" height={510}/>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#B6B1CE]">No email sent yet.</p>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#F4E8D6]/8 text-xs">
              {lead.emailConsent && !lead.marketingPaused && !lead.doubleOptInConfirmed && !lead.unsubscribedAt && (
                <Link
                  prefetch={false} href={`/confirm/${lead.publicToken}`}
                  className="rounded-full border border-[#9FD1BC]/35 bg-[#9FD1BC]/10 px-3 py-1 text-[#BCE5D4] hover:bg-[#9FD1BC]/20"
                >
                  Confirm double opt-in
                </Link>
              )}
              {lead.doubleOptInConfirmed && (
                <span className="rounded-full border border-[#9FD1BC]/30 bg-[#9FD1BC]/10 px-3 py-1 text-[#BCE5D4]">
                  Double opt-in confirmed ✓
                </span>
              )}
              <Link
                prefetch={false} href={`/unsubscribe/${lead.publicToken}`}
                className="rounded-full border border-[#F4E8D6]/14 px-3 py-1 text-[#CBC6DE] hover:text-[#F2A799]"
              >
                {lead.unsubscribedAt ? "Unsubscribed" : "Unsubscribe link"}
              </Link>
            </div>

            {waMsg?.whatsappUrl && (
              <div className="pt-2 border-t border-[#F4E8D6]/8 space-y-1.5">
                <a
                  href={waMsg.whatsappUrl} download="ritual-note.txt"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#9FD1BC]/40 bg-[#9FD1BC]/14 px-4 py-2 text-xs font-medium text-[#BCE5D4] hover:bg-[#9FD1BC]/22 transition"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Save WhatsApp preview
                </a>
                <p className="text-[10px] text-[#B4AECA]">
                  Mode: {waMsg.whatsappMode ?? "approved_template_only"} · Local preview only.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* HERO FEATURE: Fast-Forward Time Simulator */}
      <section className="card-night rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-[#F3CD87] font-medium">
              <FastForward className="h-4 w-4" />
              Simulation · confirm updates, mark a buyer and approve each draft
            </div>
            <h2 className="font-serif text-3xl text-[#FFF6E7]">Fast-forward time</h2>
            <p className="text-xs text-[#BBB6D4]">
              Usual bedtime: <span className="font-mono text-[#FFF6E7]">{lead.bedtime} IST</span> · Night 2 is planned for{" "}
              <span className="font-mono text-[#BCE5D4]">{night2Time}</span> (45 min before, never after) · Clock:{" "}
              <span className="font-mono text-[#F8D89B]">Day {lead.simulatedDay}</span> · Servings left:{" "}
              <span className="font-mono text-[#FFF6E7]">{lead.servingsRemaining}</span>
            </p>
          </div>
          {isStockOut && !lead.marketingPaused && (
            <span className="rounded-full border border-[#E07A68]/40 bg-[#E07A68]/14 px-3 py-1 text-xs text-[#F2A799]">
              {prod.name} marked out of stock
            </span>
          )}
        </div>

        {lead.marketingPaused ? <p className="text-sm">Reminders paused · {lead.pauseReason}</p> :
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {STAGES.map((s) => {
            const day=s.key==="reorder"?prod.servings-4:s.day;
            const passed=lead.simulatedDay>=day;
            const active = lead.journeyStage === s.key;
            return (
              <button
                key={s.key}
                type="button"
                disabled={passed || busyAction !== null || Boolean(lead.deletedAt)}
                onClick={()=>handleFastForward(s.key, s.key === "reorder" && isStockOut)}
                className={`text-left rounded-2xl border p-4 transition cursor-pointer disabled:opacity-50 ${
                  active
                    ? "border-[#F3CD87] bg-[#F3CD87]/16"
                    : passed
                      ? "border-[#9FD1BC]/35 bg-[#9FD1BC]/8"
                      : "border-[#F4E8D6]/12 bg-[#12102C] hover:border-[#F3CD87]/50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-[#BBB6D4]">Day {day}</span>
                  {busyAction === s.key ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#F3CD87]" />
                  ) : passed ? (
                    <Check className="h-3.5 w-3.5 text-[#9FD1BC]" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 text-[#B4AECA]" />
                  )}
                </div>
                <div className="font-medium text-sm text-[#FFF6E7] mt-1">{s.label}</div>
                <div className="text-[11px] text-[#BBB6D4] mt-0.5">{s.hint}</div>
              </button>
            );
          })}
        </div>}
        {lead.becameBuyer && lead.simulatedDay>=2 && !lead.marketingPaused && <div className="flex flex-wrap items-center gap-3 text-sm"><span>Did you use it on Night 2?</span>{["I used it on Night 2","I skipped Night 2"].map((t,i)=><button key={t} disabled={!!busyAction} className="rounded-full bg-white/10 px-5 py-3" onClick={()=>handleSendReply(t)}>{i?"Skipped it":"Yes"}</button>)}</div>}
        {/* Simulated reply box feeding Replies inbox + STOP + Complaint pause */}
        <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#FFF6E7]">
              Reply as {lead.name.split(" ")[0]} (tagged by local AI or rules)
            </span>
            <ActorBadge actor="ai" label="Touchpoint tagger" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REPLIES.map((qr) => (
              <button
                key={qr}
                type="button"
                onClick={() => handleSendReply(qr)}
                disabled={busyAction !== null || Boolean(lead.deletedAt)}
                className="rounded-full border border-[#F4E8D6]/12 bg-[#FFF6E7]/5 px-2.5 py-1 text-[11px] text-[#D2CDE4] hover:border-[#F3CD87]/45 hover:text-[#FFF6E7] transition cursor-pointer"
              >
                &ldquo;{qr.slice(0, 34)}{qr.length > 34 ? "…" : ""}&rdquo;
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder='Type any reply — e.g. "Taste was great!" or "band karo"'
              className="flex-1 rounded-xl border border-[#F4E8D6]/14 bg-[#0C0A21] px-3.5 py-2 text-sm text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/70"
            />
            <button
              type="button"
              onClick={() => handleSendReply()}
              disabled={busyAction !== null || !replyText.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F3CD87] px-4 py-2 text-xs font-semibold text-[#0C0A21] hover:bg-[#E2B588] disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" /> Send reply
            </button>
          </div>

          {replies.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#F4E8D6]/8">
              {replies.map((r) => (
                <div key={r.id} className="rounded-xl border border-[#F4E8D6]/8 bg-[#171432] p-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#FFF6E7]">&ldquo;{r.text}&rdquo;</span>
                    <span className="rounded-full bg-[#B8A7D9]/16 text-[#D2C6EA] px-2 py-0.5 text-[10px]">{r.touchpoint}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] ${r.sentiment === "positive" ? "bg-[#9FD1BC]/16 text-[#BCE5D4]" : r.sentiment === "negative" ? "bg-[#E07A68]/16 text-[#F2A799]" : "bg-[#FFF6E7]/10 text-[#C9BAA9]"}`}>{r.sentiment}</span>
                    <span className="font-mono text-[10px] text-[#BBB6D4]">reorder {r.reorderLikelihood}%</span>
                  </div>
                  <div className="text-[#BBB6D4]">Draft reply: {r.draftReply}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <details className="card-night p-5 rounded-2xl text-sm">
        <summary className="cursor-pointer">Decision log · {data.audit?.length??0} records</summary>
        {data.audit?.map(a=><details key={a.id} className="my-4">
          <summary className="cursor-pointer text-[#F3CD87]">{a.action.replaceAll("_"," ")} · {a.actor} · {a.promptVersion}</summary>
          <p className="my-3">{a.inputSummary}</p>
          <pre className="whitespace-pre-wrap break-all text-xs text-[#CBC6DE]">{JSON.stringify(a.outputJson,null,2)}</pre>
        </details>)}
      </details>
      {/* Your Journey Timeline + Messages */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 card-night rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl text-[#FFF6E7]">Your journey timeline</h2>
            <span className="text-xs text-[#BBB6D4]">{events.length} logged steps</span>
          </div>
          <div className="space-y-3 border-l border-[#F4E8D6]/14 pl-4 ml-1.5">
            {events.map((ev) => (
              <div key={ev.id} className="relative space-y-1">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#F3CD87] ring-4 ring-[#191637]" />
                <div className="flex flex-wrap items-center gap-2">
                  <ActorBadge actor={ev.actor as "ai" | "rule" | "human" | "system" | "lead"} />
                  {ev.promptVersion && (
                    <span className="font-mono text-[10px] text-[#BBB6D4]">{ev.promptVersion}</span>
                  )}
                  <span className="text-[11px] text-[#B4AECA]">{formatShortDate(ev.createdAt)}</span>
                </div>
                <p className="text-sm text-[#EDE3D6] leading-relaxed">{ev.summary}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 space-y-4">
          <div className="card-night rounded-3xl p-6 space-y-3">
            <h2 className="font-serif text-2xl text-[#FFF6E7]">Messages ({messages.length})</h2>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {messages.map((m) => (
                <div key={m.id} className="rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C] p-3.5 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[#FFF6E7] uppercase tracking-wider text-[10px]">
                      {m.channel} · {m.kind.replaceAll("_", " ")}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] ${m.claimCheckPassed ? "bg-[#9FD1BC]/15 text-[#BCE5D4]" : "bg-[#E07A68]/15 text-[#F2A799]"}`}>
                      {m.claimCheckPassed ? "Claims OK" : "Blocked claim"}
                    </span>
                  </div>
                  {m.deliveryStatus==="preview_only" && <a href={"/api/inbox/"+m.id} className="underline text-[#F3CD87]">Open local email</a>}
                  {m.subject && <div className="font-medium text-[#F8D89B]">{m.subject}</div>}
                  <p className="text-[#D2CDE4] leading-relaxed whitespace-pre-wrap">{m.body}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] text-[#B6B1CE]">
                    <span>Approval: {m.approvalStatus.replaceAll("_", " ")}</span>
                    <span>·</span>
                    <span>Delivery: {m.deliveryStatus.replaceAll("_", " ")}</span>
                    {m.scheduledFor && (
                      <>
                        <span>·</span>
                        <span className="font-mono text-[#BCE5D4]">{m.scheduledFor}</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Delete My Data (India DPDP Act spirit) */}
          <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#150F0C] p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#FFF6E7]">Privacy (India DPDP Act spirit)</div>
              <div className="text-[11px] text-[#B6B1CE]">Erase your name, email, phone &amp; notes anytime.</div>
            </div>
            {!confirmDelete ? (
              <button
                type="button"
                disabled={Boolean(lead.deletedAt)}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E07A68]/35 px-3 py-1.5 text-xs text-[#F2A799] hover:bg-[#E07A68]/14 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete my data
              </button>
            ) : (
              <div className="flex gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-full border border-[#F4E8D6]/18 px-3 py-1 text-xs text-[#CBC6DE] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction === "delete"}
                  onClick={handleDeleteData}
                  className="rounded-full bg-[#E07A68] px-3 py-1 text-xs font-semibold text-[#0C0A21] cursor-pointer"
                >
                  Confirm delete
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
