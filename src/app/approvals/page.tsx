"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, Clock, X } from "lucide-react";
import { FounderShell } from "@/components/founder/FounderShell";
import { useDesk, api } from "@/components/founder/useDesk";
import { KIND_WORDS, ROUTE_WORDS } from "@/lib/ui/stage";
import { quoteOf } from "@/lib/ui/ritual";

export default function ApprovalsPage() {
  const [realOnly, setRealOnly] = useState(false);
  const { leads, reload } = useDesk(realOnly);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const rows = (leads ?? []).filter((l) => l.pendingMessage);

  async function decide(id: string, decision: "approved" | "rejected", label: string) {
    setBusy(id);
    try { await api(`/api/messages/${id}/decide`, "POST", decision === "rejected" ? { decision, reason: "Held for now by founder" } : { decision }); setNote(label); await reload(); }
    catch (e) { setNote(e instanceof Error ? e.message : "That did not work."); }
    finally { setBusy(null); setTimeout(() => setNote(null), 6000); }
  }

  return (
    <FounderShell>
      <header className="f-head">
        <div>
          <div className="f-eyebrow">Approval queue</div>
          <h1>Drafts waiting for your yes</h1>
          <p>Every message here is prepared but not sent. Approve to send it, or hold it and nothing goes out.</p>
        </div>
        <div className="f-filters">
          <button className="f-filter" aria-pressed={!realOnly} onClick={() => setRealOnly(false)}>With sample people</button>
          <button className="f-filter" aria-pressed={realOnly} onClick={() => setRealOnly(true)}>Only real sign-ups</button>
        </div>
      </header>
      {!leads ? (
        <div className="f-grid">{[0, 1].map((i) => <div key={i} className="f-skel" style={{ height: 220 }} />)}</div>
      ) : rows.length === 0 ? (
        <section className="f-panel"><div className="f-empty"><b>No drafts waiting.</b>When the system prepares a message, it waits here for you.</div></section>
      ) : (
        <div className="f-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(440px,1fr))" }}>
          {rows.map((l) => {
            const m = l.pendingMessage!;
            const ready = !l.marketingPaused && l.emailConsent !== false;
            return (
              <article key={m.id} className="f-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span className="f-score">{l.sleepScore}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Link href={`/people/${l.publicToken}`} style={{ font: "600 16px DM, sans-serif" }}>{l.name}</Link>{l.isSeed && <span className="f-small"> · sample</span>}
                    <div className="f-own" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.openAnswer ? `“${quoteOf(l.openAnswer, 80)}”` : "No words shared"}</div>
                  </div>
                  <span className="f-tag gold">{KIND_WORDS[m.kind] ?? m.kind}</span>
                </div>
                <div className="f-why"><span><b>Why:</b> {ROUTE_WORDS[l.route] ?? l.route}. {quoteOf(l.routeReason, 160)}</span></div>
                <div className="f-letter">
                  <span className="f-notsent"><Clock size={12} aria-hidden="true" /> Not sent yet</span>
                  {m.subject && <h3 className="subj" style={{ paddingRight: 120 }}>{m.subject}</h3>}
                  <p>{m.body}</p>
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: "auto" }}>
                  <button className="f-btn gold" disabled={!!busy || !ready} onClick={() => decide(m.id, "approved", `Approved for ${l.name}.`)}><Check size={15} aria-hidden="true" /> Approve and send</button>
                  <button className="f-btn lilac" disabled={!!busy} onClick={() => decide(m.id, "rejected", `Held for ${l.name}. Nothing was sent.`)}><X size={15} aria-hidden="true" /> Hold for now</button>
                  <Link className="f-btn ghost" href={`/people/${l.publicToken}`}>Open person</Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {note && <div className="f-toast" role="status">{note}</div>}
    </FounderShell>
  );
}
