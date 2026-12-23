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
  RefreshCw,
  ArrowRight,
  Clock,
  FlaskConical,
  Moon,
  PauseCircle,
} from "lucide-react";
import {
  ARCHETYPES,
  INDIA_HELPLINES,
  PRODUCTS,
  type ArchetypeId,
  type ProductId,
} from "@/lib/domain/catalog";
import { getNight2ReminderTime } from "@/lib/domain/rules";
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
  audit?: Array<{
    id: string;
    action: string;
    actor: string;
    promptVersion: string;
    inputSummary: string;
    outputJson: unknown;
  }>;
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
  { key: "launch_day", label: "Night 1 · Welcome", day: 1, hint: "Launch note preview" },
  { key: "night_2", label: "Night 2 check-in", day: 2, hint: "45m before bedtime" },
  { key: "week_1", label: "Week 1 reflection", day: 7, hint: "One-tap note" },
  { key: "reorder", label: "Reorder check", day: 26, hint: "Checks stock first" },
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
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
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
      flash(json.summary || `Moved preview to ${stage.replaceAll("_", " ")}.`);
      await load();
    } else {
      flash(json.error || "Could not jump ahead.");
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
      flash("Thanks — we saved your reply locally.");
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
      flash(
        !data.lead.becameBuyer
          ? "Marked as first-order buyer (demo only)."
          : "Demo buyer mark removed."
      );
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
      <div className="py-24 text-center space-y-3" role="status" aria-live="polite">
        <div className="mx-auto h-8 w-8 rounded-full border-2 border-[#F3CD87] border-t-transparent animate-spin" />
        <p className="text-sm text-[#CBC6DE]">
          We are still reading your note &amp; preparing your card…
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="card-night rounded-3xl p-10 text-center max-w-lg mx-auto space-y-4">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F8D89B]">
          Result not found
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl text-[#FFF6E7]">
          {error ?? "We could not find this sleep check result."}
        </h1>
        <p className="text-sm text-[#CBC6DE]">
          Start a fresh check whenever you&apos;re ready — it takes about a minute.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#F3CD87] px-6 py-2.5 text-sm font-semibold text-[#1B1530] hover:bg-[#ffe1a6] transition"
        >
          Take the sleep check <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const { lead, messages, replies } = data;
  const arch = ARCHETYPES[lead.archetype] ?? ARCHETYPES.overthinker;
  const prod = PRODUCTS[lead.bestFirstProduct] ?? PRODUCTS["chocolate-fudge"];
  const isDistress = lead.route === "distress_helpline" || lead.flags.includes("self_harm_distress");
  const isSafety = lead.route === "safety_care" || isDistress;
  const refUrl = `${data.origin}/?ref=${lead.referralCode}`;
  const night2Time = getNight2ReminderTime(lead.bedtime);
  const waMsg =
    !lead.marketingPaused && lead.whatsappOptIn
      ? messages.find((m) => m.whatsappUrl && m.deliveryStatus === "preview_only")
      : undefined;
  const resultEmail = messages.find((m) =>
    ["result_email", "safety_care", "distress_helpline"].includes(m.kind)
  );
  const isStockOut = data.stockState[lead.bestFirstProduct] === false || lead.orderOutOfStock;
  const firstName = lead.name.split(" ")[0];

  return (
    <div className="space-y-8">
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 left-5 ml-auto z-50 max-w-sm rounded-2xl border border-[#F3CD87]/45 bg-[#1F1A36] px-4 py-3 text-sm text-[#FFF6E7] shadow-2xl"
        >
          {toast}
        </div>
      )}

      {/* Pending read banner — plain words, zero internal jargon */}
      {lead.aiPending && (
        <div className="rounded-2xl border border-[#B8A7D9]/40 bg-[#B8A7D9]/12 px-4 py-3 flex items-center gap-3 text-sm text-[#D2C6EA]">
          <Clock className="h-4 w-4 shrink-0" />
          <span>
            We are still reading your note. Your personal card is ready below while we finish — nothing else is asked twice.
          </span>
        </div>
      )}

      {/* Distress / Helpline calm hold (zero product push!) */}
      {isDistress && (
        <div className="rounded-3xl border border-[#E07A68]/60 bg-[#201418] p-6 sm:p-7 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E07A68]/50 bg-[#E07A68]/18 text-[#F2A799]">
              <PhoneCall className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-serif text-3xl text-[#FFF6E7]">
                Support is here right now
              </h2>
              <p className="text-sm text-[#F2CFC8] leading-relaxed">
                All updates have stopped. This local demo cannot call anyone. You deserve support — if you are in immediate danger, contact local emergency services or reach out to someone nearby.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {INDIA_HELPLINES.map((h) => (
              <div key={h.number} className="rounded-2xl border border-[#E07A68]/35 bg-[#0F0D27] p-4">
                <div className="text-xs text-[#F2CFC8]">{h.name}</div>
                <a
                  href={`tel:+91${h.number}`}
                  className="font-mono text-2xl font-semibold text-[#FFF6E7] mt-1 inline-block hover:underline"
                >
                  {h.number}
                </a>
                {h.alt && <div className="font-mono text-xs text-[#CBC6DE]">{h.alt}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Safety care banner (no product push!) */}
      {!isDistress && isSafety && (
        <div className="rounded-3xl border border-[#E07A68]/45 bg-[#201418]/90 p-5 sm:p-6 flex items-start gap-3.5">
          <ShieldAlert className="h-5 w-5 text-[#F2A799] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl text-[#FFF6E7]">Holding off on any product suggestions</h2>
            <p className="text-sm text-[#E5CBC5] leading-relaxed">
              Soo Rich is evening confectionery, not medicine, and cannot diagnose or treat any condition. Please check with your doctor before trying new food products alongside health conditions, allergies, pregnancy, or medicines.
            </p>
          </div>
        </div>
      )}

      {/* Calm paused-after-problem-reply state */}
      {!isSafety && lead.marketingPaused && (
        <div className="rounded-2xl border border-[#E07A68]/45 bg-[#E07A68]/12 px-5 py-4 flex items-start gap-3">
          <PauseCircle className="h-5 w-5 text-[#F2A799] shrink-0 mt-0.5" />
          <div className="space-y-0.5 text-sm">
            <div className="font-semibold text-[#FFF6E7]">
              {lead.unsubscribedAt ? "All updates stopped" : "Updates are paused"}
            </div>
            <p className="text-[#E5CBC5] text-xs leading-relaxed">
              {lead.unsubscribedAt
                ? "No further reminders will be prepared unless you choose to start again."
                : "No automated reminders are scheduled while our team reads your note."}
            </p>
          </div>
        </div>
      )}

      {lead.deletedAt && (
        <div className="rounded-2xl border border-[#9FD1BC]/35 bg-[#9FD1BC]/10 px-4 py-3 text-sm text-[#BCE5D4]">
          This profile was removed on {formatShortDate(lead.deletedAt)}.
        </div>
      )}

      {/* Top Grid: Personal Result Card + Shareable PNG */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 card-night rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {lead.doubleOptInConfirmed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9FD1BC]/45 bg-[#9FD1BC]/14 px-3 py-1 text-xs font-medium text-[#BCE5D4]">
                <Check className="h-3.5 w-3.5" /> Updates confirmed
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-[#F3CD87]/40 bg-[#F3CD87]/14 px-3 py-1 text-xs font-medium text-[#F8D89B]">
                Keep your result · confirm email updates below
              </span>
            )}
            <span className="inline-flex items-center rounded-full border border-[#F4E8D6]/14 bg-[#FFF6E7]/6 px-3 py-1 text-[11px] text-[#CBC6DE]">
              Saved on this device (local preview)
            </span>
          </div>

          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#F3CD87]">
              {arch.badgeSymbol} Hi {firstName}, your sleep check result
            </div>
            <h1 className="font-serif text-4xl sm:text-[54px] text-[#FFF6E7] mt-1 leading-[1.06]">
              {arch.name}
            </h1>
            <p className="font-serif italic text-xl sm:text-2xl text-[#DDD9EE] mt-1">
              &ldquo;{arch.tagline}&rdquo;
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#0F0D27] p-4">
              <div className="text-[11px] text-[#BBB6D4]">Sleep score</div>
              <div className="font-mono text-2xl sm:text-3xl font-semibold text-[#FFF6E7] mt-0.5">
                {lead.sleepScore} <span className="text-sm font-normal text-[#BBB6D4]">/ 100</span>
              </div>
              <div className="text-[11px] text-[#A7A1C0] mt-0.5">From your five answers</div>
            </div>
            <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#0F0D27] p-4">
              <div className="text-[11px] text-[#BBB6D4]">Saved status</div>
              <div className="font-mono text-lg sm:text-xl font-semibold text-[#BCE5D4] mt-1.5">
                {lead.doubleOptInConfirmed ? "Confirmed" : "Ready locally"}
              </div>
              <div className="text-[11px] text-[#A7A1C0] mt-0.5">No queue slot promised</div>
            </div>
          </div>

          {/* Own words carried forward */}
          <div className="space-y-2.5 rounded-2xl border border-[#B8A7D9]/30 bg-[#B8A7D9]/10 p-4 sm:p-5">
            <div className="text-xs font-semibold text-[#D2C6EA]">
              We never asked about the same concern twice
            </div>
            {lead.openAnswer ? (
              <blockquote className="text-sm text-[#EDE3D6] leading-relaxed">
                &ldquo;{lead.openAnswer}&rdquo;
              </blockquote>
            ) : (
              <p className="text-sm text-[#EDE3D6]">
                Concern carried from your check: {lead.primaryConcern}.
              </p>
            )}
            {lead.followUpQuestion && (
              <div className="rounded-xl border border-[#F3CD87]/30 bg-[#171432] p-3 text-xs text-[#F8D89B]">
                Optional follow-up: {lead.followUpQuestion}
              </div>
            )}
          </div>

          {/* Product ritual idea (hidden on safety hold / pause / city waitlist!) */}
          {!isSafety && !lead.marketingPaused && lead.route !== "city_waitlist" ? (
            <div className="rounded-2xl border border-[#F4E8D6]/12 bg-[#0F0D27] p-4 flex items-start gap-4">
              <span
                className="h-12 w-12 rounded-xl shrink-0 border border-[#F4E8D6]/20"
                style={{ background: prod.swatchHex }}
              />
              <div className="space-y-0.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9FD1BC]">
                  An evening ritual idea · not medicine
                </div>
                <div className="font-serif text-2xl text-[#FFF6E7]">{prod.name}</div>
                <p className="text-sm text-[#DDD9EE]">&ldquo;{prod.ritualLine}&rdquo;</p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#0F0D27] p-4 text-xs text-[#CBC6DE]">
              Product suggestions are on hold.
            </div>
          )}

          {/* Unconfirmed vs Confirmed explainer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div
              className={`rounded-2xl border p-3.5 space-y-1 ${
                !lead.doubleOptInConfirmed
                  ? "border-[#F3CD87]/45 bg-[#F3CD87]/10"
                  : "border-[#F4E8D6]/10 bg-[#0F0D27]/60 opacity-70"
              }`}
            >
              <div className="font-semibold text-[#F8D89B]">Keep your result</div>
              <p className="text-[#DDD9EE] leading-relaxed">
                Open your local welcome email and confirm updates when you&apos;d like to hear from us.
              </p>
            </div>
            <div
              className={`rounded-2xl border p-3.5 space-y-1 ${
                lead.doubleOptInConfirmed
                  ? "border-[#9FD1BC]/50 bg-[#9FD1BC]/12"
                  : "border-[#F4E8D6]/10 bg-[#0F0D27]/60 opacity-75"
              }`}
            >
              <div className="font-semibold text-[#BCE5D4]">
                Confirmed {lead.doubleOptInConfirmed ? "✓" : ""}
              </div>
              <p className="text-[#DDD9EE] leading-relaxed">
                You&apos;re confirmed for quiet launch notes and ritual updates you asked for.
              </p>
            </div>
          </div>

          {/* Privacy / DPDP Delete My Data */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#F4E8D6]/10">
            <p className="text-xs text-[#B6B1CE]">
              Erase your name, email, phone &amp; notes anytime. Unsubscribe in one tap.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                disabled={Boolean(lead.deletedAt)}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[#E07A68]/40 px-4 py-1.5 text-xs text-[#F2A799] hover:bg-[#E07A68]/14 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete my data
              </button>
            ) : (
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[40px] rounded-full border border-[#F4E8D6]/18 px-3.5 py-1 text-xs text-[#CBC6DE] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction === "delete"}
                  onClick={handleDeleteData}
                  className="min-h-[40px] rounded-full bg-[#E07A68] px-4 py-1 text-xs font-semibold text-[#1B1530] cursor-pointer"
                >
                  Confirm delete
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right column: Share Card + Local Inbox Welcome */}
        <div className="lg:col-span-5 space-y-4">
          <div className="card-night rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-medium text-[#FFF6E7]">Your personal sleep card</span>
              <span className="text-[11px] font-mono text-[#B6B1CE]">PNG · ready to save</span>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/card/${encodeURIComponent(lead.publicToken)}`}
              alt={`${arch.name} card`}
              className="w-full rounded-2xl border border-[#F4E8D6]/12 bg-[#0F0D27]"
            />
            <div className="grid grid-cols-3 gap-2">
              <a
                href={`/api/card/${encodeURIComponent(lead.publicToken)}`}
                download={`soorich-${lead.archetype}.png`}
                className="min-h-[42px] inline-flex items-center justify-center gap-1 rounded-full border border-[#F4E8D6]/18 px-2.5 py-2 text-[11px] font-medium text-[#FFF6E7] hover:border-[#F3CD87]/50 transition"
              >
                <Download className="h-3.5 w-3.5 shrink-0" /> Story
              </a>
              <a
                href={`/api/card/${encodeURIComponent(lead.publicToken)}?wide=1`}
                download="sleep-preview.png"
                className="min-h-[42px] inline-flex items-center justify-center gap-1 rounded-full border border-[#F4E8D6]/18 px-2.5 py-2 text-[11px] font-medium text-[#FFF6E7] hover:border-[#F3CD87]/50 transition"
              >
                <Download className="h-3.5 w-3.5 shrink-0" /> Wide
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(refUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="min-h-[42px] inline-flex items-center justify-center gap-1 rounded-full bg-[#FFF6E7]/10 px-2.5 py-2 text-[11px] font-medium text-[#FFF6E7] hover:bg-[#FFF6E7]/16 transition cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#9FD1BC]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Share"}
              </button>
            </div>
            <div className="rounded-xl border border-[#F4E8D6]/10 bg-[#0F0D27] px-3 py-2 font-mono text-[11px] text-[#CBC6DE] truncate">
              {refUrl}
            </div>
          </div>

          {/* Local Inbox Welcome + Double opt-in */}
          <div className="card-night rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#FFF6E7]">
                <Mail className="h-4 w-4 text-[#F3CD87]" />
                Welcome email · local inbox
              </div>
              <span className="rounded-full border border-[#F3CD87]/35 bg-[#F3CD87]/12 px-2 py-0.5 font-mono text-[9px] text-[#F8D89B]">
                LOCAL PREVIEW
              </span>
            </div>
            {resultEmail ? (
              <div className="space-y-2.5 text-xs">
                <div className="text-[#EDE3D6] font-medium">{resultEmail.subject}</div>
                <p className="text-[11px] text-[#B6B1CE] leading-relaxed">
                  No email left this device. Open the preview to read your welcome note and confirm updates.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (!showEmailPreview) void fetch(`/api/open/${resultEmail.id}`, { method: "POST" });
                    setShowEmailPreview(showEmailPreview ? null : resultEmail.id);
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full bg-[#F3CD87] px-4 py-2 text-xs font-semibold text-[#1B1530] hover:bg-[#ffe1a6] transition cursor-pointer"
                >
                  {showEmailPreview ? "Close local inbox" : "Open local inbox & confirm"}
                </button>
                {showEmailPreview && (
                  <iframe
                    title="Local welcome email preview"
                    src={`/api/inbox/${resultEmail.id}`}
                    className="w-full rounded-xl border border-white/15 bg-[#0C0A21]"
                    height={510}
                  />
                )}
              </div>
            ) : (
              <p className="text-xs text-[#B6B1CE]">No welcome email preview prepared.</p>
            )}

            <div className="flex flex-wrap gap-2 pt-2.5 border-t border-[#F4E8D6]/10 text-xs">
              {lead.emailConsent &&
                !lead.marketingPaused &&
                !lead.doubleOptInConfirmed &&
                !lead.unsubscribedAt && (
                  <Link
                    prefetch={false}
                    href={`/confirm/${lead.publicToken}`}
                    className="min-h-[36px] inline-flex items-center rounded-full border border-[#9FD1BC]/40 bg-[#9FD1BC]/12 px-3.5 py-1 text-[#BCE5D4] hover:bg-[#9FD1BC]/22"
                  >
                    Confirm updates
                  </Link>
                )}
              {lead.doubleOptInConfirmed && (
                <span className="min-h-[36px] inline-flex items-center rounded-full border border-[#9FD1BC]/35 bg-[#9FD1BC]/12 px-3.5 py-1 text-[#BCE5D4]">
                  Confirmed ✓
                </span>
              )}
              <Link
                prefetch={false}
                href={`/unsubscribe/${lead.publicToken}`}
                className="min-h-[36px] inline-flex items-center rounded-full border border-[#F4E8D6]/16 px-3.5 py-1 text-[#CBC6DE] hover:text-[#F2A799]"
              >
                {lead.unsubscribedAt ? "Unsubscribed" : "Unsubscribe in one tap"}
              </Link>
            </div>

            {waMsg?.whatsappUrl && (
              <div className="pt-2.5 border-t border-[#F4E8D6]/10 space-y-1.5">
                <a
                  href={waMsg.whatsappUrl}
                  download="ritual-note.txt"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[#9FD1BC]/40 bg-[#9FD1BC]/14 px-4 py-2 text-xs font-medium text-[#BCE5D4] hover:bg-[#9FD1BC]/22 transition"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Save WhatsApp preview
                </a>
                <p className="text-[10px] text-[#A7A1C0]">
                  Local preview only — no real WhatsApp message was sent.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* User Journey & Night 2 Check-in (NO holdout jargon!) */}
      <section className="card-night rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#F3CD87]">
              Your evening journey
            </div>
            <h2 className="font-serif text-3xl sm:text-[40px] text-[#FFF6E7] leading-[1.08]">
              {lead.simulatedDay >= 2 ? `Ready for Night 2, ${firstName}?` : "How your first nights flow"}
            </h2>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#9FD1BC]/40 bg-[#9FD1BC]/12 px-3.5 py-1.5 font-mono text-[11px] text-[#BCE5D4]">
            <Moon className="h-3.5 w-3.5" />
            {lead.bedtime} bedtime → {night2Time} reminder (preview)
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {STAGES.map((s) => {
            const day = s.key === "reorder" ? prod.servings - 4 : s.day;
            const passed = lead.simulatedDay >= day;
            const active = lead.journeyStage === s.key;
            return (
              <div
                key={s.key}
                className={`rounded-2xl border p-4 space-y-1 ${
                  active
                    ? "border-[#F3CD87] bg-[#F3CD87]/14"
                    : passed
                      ? "border-[#9FD1BC]/40 bg-[#9FD1BC]/10"
                      : "border-[#F4E8D6]/12 bg-[#0F0D27]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[#BBB6D4]">
                    {s.key === "night_2" ? `Day ${day} · ${night2Time}` : `Day ${day}`}
                  </span>
                  {passed ? (
                    <Check className="h-3.5 w-3.5 text-[#9FD1BC]" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 text-[#9E98B8]" />
                  )}
                </div>
                <div className="text-sm font-semibold text-[#FFF6E7]">{s.label}</div>
                <div className="text-[11px] text-[#BBB6D4]">{s.hint}</div>
              </div>
            );
          })}
        </div>

        {isStockOut && !lead.marketingPaused && (
          <div className="rounded-xl border border-[#F3CD87]/35 bg-[#F3CD87]/10 px-4 py-2.5 text-xs text-[#F8D89B]">
            {prod.name} is currently out of stock — we won&apos;t send a reorder push, only a quiet back-in-stock note.
          </div>
        )}

        {lead.becameBuyer && lead.simulatedDay >= 2 && !lead.marketingPaused && (
          <div className="rounded-2xl border border-[#F3CD87]/40 bg-[#F3CD87]/10 p-5 space-y-3">
            <div className="font-serif text-2xl sm:text-3xl text-[#FFF6E7]">
              Did you use it on Night 2?
            </div>
            <p className="text-xs text-[#DDD9EE]">
              One tap helps us keep updates calm and honest. Local preview only.
            </p>
            <div className="flex flex-wrap gap-3">
              {["I used it on Night 2", "I skipped Night 2"].map((t, i) => (
                <button
                  key={t}
                  type="button"
                  disabled={!!busyAction}
                  onClick={() => handleSendReply(t)}
                  className={
                    i === 0
                      ? "min-h-[46px] rounded-full bg-[#F3CD87] px-6 py-2.5 text-sm font-semibold text-[#1B1530] hover:bg-[#ffe1a6] transition cursor-pointer"
                      : "min-h-[46px] rounded-full border border-[#F4E8D6]/22 bg-[#FFF6E7]/6 px-6 py-2.5 text-sm font-medium text-[#FFF6E7] hover:border-[#F3CD87]/45 transition cursor-pointer"
                  }
                >
                  {i === 0 ? "Yes, I used it" : "Skipped it"}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Reply box */}
        <div className="rounded-2xl border border-[#F4E8D6]/12 bg-[#0F0D27] p-4 sm:p-5 space-y-3">
          <div className="space-y-0.5">
            <h3 className="font-serif text-2xl text-[#FFF6E7]">Reply in your own words</h3>
            <p className="text-xs text-[#BBB6D4]">
              Tap a quick reply or write below. Saying STOP stops updates immediately; problems pause everything.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_REPLIES.map((qr) => {
              const isMelted = qr.toLowerCase().includes("melted");
              return (
                <button
                  key={qr}
                  type="button"
                  onClick={() => handleSendReply(qr)}
                  disabled={busyAction !== null || Boolean(lead.deletedAt)}
                  className={`min-h-[38px] rounded-full border px-3 py-1.5 text-xs transition cursor-pointer disabled:opacity-50 ${
                    isMelted
                      ? "border-[#E07A68]/50 bg-[#E07A68]/12 text-[#F2A799] hover:border-[#E07A68]"
                      : "border-[#F4E8D6]/14 bg-[#FFF6E7]/5 text-[#DDD9EE] hover:border-[#F3CD87]/45 hover:text-[#FFF6E7]"
                  }`}
                >
                  &ldquo;{qr}&rdquo;
                </button>
              );
            })}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder='Type any reply — e.g. "The box arrived melted" or "band karo"'
              className="flex-1 min-h-[44px] rounded-xl border border-[#F4E8D6]/16 bg-[#0C0A21] px-3.5 py-2 text-sm text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/70"
            />
            <button
              type="button"
              onClick={() => handleSendReply()}
              disabled={busyAction !== null || !replyText.trim()}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F3CD87] px-5 py-2 text-xs font-semibold text-[#1B1530] hover:bg-[#ffe1a6] disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" /> Send reply
            </button>
          </div>

          {replies.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[#F4E8D6]/10">
              {replies.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[#F4E8D6]/10 bg-[#171432] p-3 text-xs space-y-1"
                >
                  <div className="font-medium text-[#FFF6E7]">&ldquo;{r.text}&rdquo;</div>
                  <div className="text-[#BBB6D4]">Saved note: {r.draftReply}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* QUARANTINED DEMO-ONLY TRAY — visually separated from real user actions */}
      <section
        aria-label="Demo only controls"
        className="rounded-3xl border border-dashed border-[#E07A68]/70 bg-[#1D1418]/90 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="inline-flex self-start items-center gap-1.5 rounded-full border border-[#E07A68]/60 bg-[#E07A68]/18 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#F2A799]">
            <FlaskConical className="h-3.5 w-3.5" /> Demo only · not shown to real visitors
          </span>
          <span className="text-xs text-[#E5CBC5]">
            Clock: Day {lead.simulatedDay} · Confirm updates above before jumping
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {STAGES.map((s) => {
            const day = s.key === "reorder" ? prod.servings - 4 : s.day;
            const passed = lead.simulatedDay >= day;
            return (
              <button
                key={s.key}
                type="button"
                disabled={passed || lead.marketingPaused || busyAction !== null || Boolean(lead.deletedAt)}
                onClick={() => handleFastForward(s.key, s.key === "reorder" && isStockOut)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-full border border-[#E07A68]/45 bg-[#FFF6E7]/5 px-4 py-1.5 text-xs text-[#EDE3D6] hover:border-[#F3CD87] disabled:opacity-45 cursor-pointer"
              >
                {busyAction === s.key ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FastForward className="h-3.5 w-3.5 text-[#F2A799]" />
                )}
                Jump: {s.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleMarkBuyer}
            disabled={busyAction === "buyer"}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium transition cursor-pointer ${
              lead.becameBuyer
                ? "border-[#9FD1BC]/55 bg-[#9FD1BC]/18 text-[#BCE5D4]"
                : "border-[#F3CD87]/45 bg-[#F3CD87]/10 text-[#F8D89B]"
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {lead.becameBuyer ? "Buyer marked (demo)" : "Mark as buyer (demo)"}
          </button>
        </div>

        {data.audit && data.audit.length > 0 && (
          <details className="rounded-xl border border-[#F4E8D6]/12 bg-[#0F0D27] p-3.5 text-xs">
            <summary className="cursor-pointer font-medium text-[#CBC6DE]">
              Local decision log ({data.audit.length} records · debug only)
            </summary>
            <div className="mt-3 space-y-3">
              {data.audit.map((a) => (
                <details key={a.id} className="border-t border-[#F4E8D6]/8 pt-2">
                  <summary className="cursor-pointer text-[#F3CD87] font-mono text-[11px]">
                    {a.action.replaceAll("_", " ")} · {a.actor} · {a.promptVersion}
                  </summary>
                  <p className="my-2 text-[#DDD9EE]">{a.inputSummary}</p>
                  <pre className="overflow-x-auto whitespace-pre-wrap break-all text-[11px] font-mono text-[#CBC6DE]">
                    {JSON.stringify(a.outputJson, null, 2)}
                  </pre>
                </details>
              ))}
            </div>
          </details>
        )}

        <details className="rounded-xl border border-[#F4E8D6]/12 bg-[#0F0D27] p-3.5 text-xs">
          <summary className="cursor-pointer font-medium text-[#CBC6DE]">
            Local message previews ({messages.length})
          </summary>
          <div className="mt-3 space-y-2.5">
            {messages.map((m) => (
              <div key={m.id} className="rounded-xl border border-[#F4E8D6]/10 bg-[#171432] p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase text-[#FFF6E7]">
                    {m.channel} · {m.kind.replaceAll("_", " ")}
                  </span>
                  <span className="font-mono text-[10px] text-[#BCE5D4]">
                    {m.approvalStatus.replaceAll("_", " ")} · {m.deliveryStatus.replaceAll("_", " ")}
                  </span>
                </div>
                {m.subject && <div className="font-medium text-[#F8D89B]">{m.subject}</div>}
                <p className="text-[#D2CDE4] whitespace-pre-wrap leading-relaxed">{m.body}</p>
                {m.scheduledFor && (
                  <div className="font-mono text-[10px] text-[#BCE5D4]">Planned: {m.scheduledFor}</div>
                )}
                {m.deliveryStatus === "preview_only" && (
                  <a href={`/api/inbox/${m.id}`} className="inline-block underline text-[#F3CD87]">
                    Open local email
                  </a>
                )}
              </div>
            ))}
          </div>
        </details>
      </section>
    </div>
  );
}
