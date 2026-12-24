"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { DeliverySummary, LeadRow } from "@/lib/ui/stage";

export type ReplyRow = {
  id: string; leadId: string; leadName: string; text: string; touchpoint: string; sentiment: string; reorderLikelihood: number;
  isStop: boolean; isComplaint: boolean; isDeliveryDelay: boolean; isSimpleQuestion: boolean; draftReply: string; draftStatus: string;
  aiReason: string; aiMode: string; isSeed: boolean; createdAt: string; channel: string;
};
export type Funnel = { received: number; qualified: number; review: number; paused: number; blocked: number; optedOut: number; test: number; repeats: number; sample: number };
export type Delivery = DeliverySummary & { id: string; name: string; publicToken: string };
export type Metrics = {
  funnel: Funnel; realLeads: number; highIntentPct: number | null; aiVsFounderAgreementPct: number; costPerLeadUsd: number;
  localStats: { completions: number }; stockState: Record<string, boolean>; aiProvider: string; liveEmailConfigured: boolean;
  temporaryStorage: boolean; founderSignIn: boolean; dbBackend: string;
};
type Desk = { leads: LeadRow[]; replies: ReplyRow[]; metrics: Metrics; deliveries: Delivery[] };
type State = { desk: Desk | null; error: string | null; loadedAt: number | null; joined: string | null };

const REFRESH_MS = 8000;
const EMPTY: State = { desk: null, error: null, loadedAt: null, joined: null };

// One store for the whole founder side: the menu and the page read the same numbers from one request.
let state = EMPTY;
let inFlight: Promise<void> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let toast: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const publish = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); };

function announce(rows: LeadRow[]) {
  if (!state.desk) return;
  const known = new Set(state.desk.leads.map((l) => l.id)), fresh = rows.find((l) => !l.isSeed && !known.has(l.id));
  if (!fresh) return;
  if (toast) clearTimeout(toast);
  toast = setTimeout(() => publish({ joined: null }), 9000);
  publish({ joined: fresh.isSpam ? `A sign-up was blocked: ${fresh.name}.` : `${fresh.name} just joined. Sleep score ${fresh.sleepScore}.` });
}

async function fetchDesk() {
  try {
    const response = await fetch("/api/desk", { cache: "no-store" });
    if (response.status === 401) return publish({ error: "Your sign-in has ended. Sign in again to see new people." });
    if (!response.ok) throw new Error();
    const desk = (await response.json()) as Desk;
    announce(desk.leads);
    publish({ desk, error: null, loadedAt: Date.now() });
  } catch { publish({ error: "The desk could not load just now. It will try again in a few seconds." }); }
}
const refresh = () => (inFlight ??= fetchDesk().finally(() => { inFlight = null; }));
/** After a change, wait for any older read to finish so the screen cannot show the state from before it. */
async function reload() { await inFlight; await refresh(); }

function subscribe(listener: () => void) {
  listeners.add(listener);
  timer ??= setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer) { clearInterval(timer); timer = null; }
  };
}

/** People, replies, totals and recent emails for the founder desk, kept fresh while the tab is visible. */
export function useDesk(realOnly = false) {
  const { desk, error, loadedAt, joined } = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  useEffect(() => { refresh(); }, []);
  const leads = useMemo(() => desk ? (realOnly ? desk.leads.filter((l) => !l.isSeed) : desk.leads) : null, [desk, realOnly]);
  return { leads, replies: desk?.replies ?? [], metrics: desk?.metrics ?? null, deliveries: desk?.deliveries ?? [], error, loadedAt, reload, joined };
}

export async function api(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "That did not work. Please try again.");
  return j;
}
