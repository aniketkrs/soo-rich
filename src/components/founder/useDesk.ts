"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LeadRow } from "@/lib/ui/stage";

export type ReplyRow = {
  id: string; leadId: string; leadName: string; text: string; touchpoint: string; sentiment: string; reorderLikelihood: number;
  isStop: boolean; isComplaint: boolean; isDeliveryDelay: boolean; isSimpleQuestion: boolean; draftReply: string; draftStatus: string;
  aiReason: string; aiMode: string; isSeed: boolean; createdAt: string; channel: string;
};

/** Loads people, replies and live counters for the founder desk, and keeps them fresh. */
export function useDesk(realOnly: boolean) {
  const [leads, setLeads] = useState<LeadRow[] | null>(null);
  const [replies, setReplies] = useState<ReplyRow[]>([]);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState(false);
  const [joined, setJoined] = useState<string | null>(null);
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const [l, r, m] = await Promise.all([
        fetch(`/api/leads?filter=${realOnly ? "real" : "all"}`, { cache: "no-store" }).then((x) => x.json()),
        fetch("/api/replies", { cache: "no-store" }).then((x) => x.json()),
        fetch("/api/metrics", { cache: "no-store" }).then((x) => x.json()),
      ]);
      const rows: LeadRow[] = l.leads ?? [];
      if (known.current) {
        const fresh = rows.find((x) => !x.isSeed && !known.current!.has(x.id));
        if (fresh) setJoined(`${fresh.name} just joined. Sleep score ${fresh.sleepScore}.`);
      }
      known.current = new Set(rows.map((x) => x.id));
      setLeads(rows);
      setReplies(r.replies ?? []);
      setMetrics(m);
      setError(false);
    } catch { setError(true); }
  }, [realOnly]);

  useEffect(() => {
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { if (joined) { const t = setTimeout(() => setJoined(null), 9000); return () => clearTimeout(t); } }, [joined]);

  return { leads, replies, metrics, error, reload: load, joined };
}

export async function api(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "That did not work. Please try again.");
  return j;
}
