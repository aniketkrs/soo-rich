"use client";
import { Fragment, use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Clock, FastForward, Lightbulb, Pause, Play, ShoppingBag, Sparkles, Trash2, X } from "lucide-react";
import { FounderShell } from "@/components/founder/FounderShell";
import { api } from "@/components/founder/useDesk";
import { describeAnswers } from "@/lib/ui/questions";
import { STAGE_LABEL, stageOf, KIND_WORDS, ROUTE_WORDS, JOURNEY_WORDS, ago, deliveryWords, followUpWords, istTime, type LeadRow } from "@/lib/ui/stage";
import { to12h, reminderTime } from "@/lib/ui/ritual";

type Msg = { id: string; kind: string; channel: string; subject: string | null; body: string; approvalStatus: string; deliveryStatus: string; deliveryNote: string | null; claimCheckPassed: boolean; claimCheckReason: string; scheduledFor: string | null; createdAt: string; sentAt: string | null };
type Rep = { id: string; text: string; touchpoint: string; sentiment: string; reorderLikelihood: number; isStop?: boolean; isComplaint?: boolean; isDeliveryDelay?: boolean; draftReply: string; aiReason: string; createdAt: string };
type Ev = { id: number; eventType: string; actor: string; summary: string; createdAt: string };
type Full = {
  lead: {
    id: string; publicToken: string; name: string; email: string; phone: string | null; city: string | null; pincode: string | null; bedtime: string; language: string;
    sleepScore: number; primaryConcern: string; openAnswer: string; quizAnswers?: Record<string, string>; intentScore: number; confidence: number; reasons: string[];
    buyerSignals: string[]; flags: string[]; route: string; routeReason: string; needsHumanReview: boolean; emailConsent: boolean; doubleOptInConfirmed: boolean;
    whatsappOptIn: boolean; marketingPaused: boolean; pauseReason: string | null; unsubscribedAt: string | null; journeyStage: string; becameBuyer: boolean;
    aiPending: boolean; aiMode: string; promptVersion: string; createdAt: string; resolvedAt?: string | null;
  } & Pick<LeadRow, "isSeed" | "isSpam" | "isTest" | "source" | "mergedCount" | "blockedReasons" | "scorecard" | "followUp" | "followUpStopped">;
  messages: Msg[]; replies: Rep[]; events: Ev[];
};

const DOT: Record<string, string> = { human: "#ffda94", lead: "#9de3cd", ai: "#d0c5ff", rule: "#8f8eb3", system: "#8f8eb3" };

export default function PersonPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [d, setD] = useState<Full | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/leads/by-token/${encodeURIComponent(token)}`, { cache: "no-store" });
    if (r.status === 404) { setMissing(true); return; }
    if (r.ok) setD(await r.json());
  }, [token]);
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); } }, [toast]);

  const pending = useMemo(() => d?.messages.find((m) => m.approvalStatus === "pending_approval") ?? null, [d]);
  const holdout = useMemo(() => !!d?.events.some((e) => e.eventType === "holdout"), [d]);
  const nightReply = d?.replies[0] ?? null;

  async function act(label: string, fn: () => Promise<unknown>) {
    setBusy(true);
    try { await fn(); setToast(label); await load(); }
    catch (e) { setToast(e instanceof Error ? e.message : "That did not work."); }
    finally { setBusy(false); }
  }

  if (missing)
    return <FounderShell><div className="f-empty"><b>This person is not here.</b>They may have deleted their data.<Link href="/people" className="f-btn ghost">Back to people</Link></div></FounderShell>;
  if (!d)
    return <FounderShell><div className="f-grid">{[0, 1, 2].map((i) => <div key={i} className="f-skel" style={{ height: 140 }} />)}</div></FounderShell>;

  const l = d.lead;
  const row = { ...l, pendingMessage: pending, holdout, unsubscribedAt: l.unsubscribedAt, resolvedAt: l.resolvedAt ?? null } as unknown as LeadRow;
  const [stageLabel, tone] = STAGE_LABEL[stageOf(row)];
  const answers = describeAnswers(l.quizAnswers);
  const stopped = !!l.unsubscribedAt;
  const canApprove = !!pending && !l.marketingPaused && !stopped && l.emailConsent && l.doubleOptInConfirmed;

  return (
    <FounderShell>
      <Link href="/people" className="f-btn ghost sm" style={{ marginBottom: 16 }}><ArrowLeft size={14} aria-hidden="true" /> People</Link>
      <header className="f-panel f-person-header">
        <span className="f-score lg" aria-label={`Sleep score ${l.sleepScore}`}>{l.sleepScore}</span>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className={"f-tag " + tone}>{stageLabel}</span>
            <span className="f-tag plain">{JOURNEY_WORDS[l.journeyStage] ?? l.journeyStage}</span>
            {l.becameBuyer && <span className="f-tag mint">Buyer</span>}
            {(l.isSeed || l.isTest) && <span className="f-tag grey">{l.isSeed ? "Sample person" : "Our own test"}</span>}
            {holdout && <span className="f-tag grey">No Night 2 reminder · holdout group</span>}
          </div>
          <h1 style={{ font: "500 40px/1.1 Instrument, Georgia, serif", margin: "12px 0 8px" }}>{l.name}</h1>
          <p className="f-own lg" style={{ margin: 0 }}>{l.openAnswer ? `“${l.openAnswer}”` : <span className="f-muted" style={{ fontSize: 16 }}>No words shared. Sleep score from the five answers only.</span>}</p>
        </div>
        <div className="f-person-actions">
          <button className="f-btn lilac" disabled={busy || stopped} onClick={() => act(l.marketingPaused ? "Journey resumed." : "Journey paused. Nothing more goes out.", () => api(`/api/leads/${l.id}`, "PATCH", { pauseJourney: !l.marketingPaused }))}>
            {l.marketingPaused ? <><Play size={15} aria-hidden="true" /> Resume journey</> : <><Pause size={15} aria-hidden="true" /> Pause journey</>}
          </button>
          <button className="f-btn ghost" disabled={busy} onClick={() => act(l.becameBuyer ? "Buyer mark removed." : "Marked as buyer. This feeds the learning loop.", () => api(`/api/leads/${l.id}`, "PATCH", { becameBuyer: !l.becameBuyer }))}>
            <ShoppingBag size={15} aria-hidden="true" /> {l.becameBuyer ? "Unmark buyer" : "Mark as buyer"}
          </button>
        </div>
      </header>

      {l.blockedReasons.length > 0 && <div className="f-why" role="note" style={{ marginTop: 18 }}><span><b>Blocked:</b> {l.blockedReasons.join(". ")}. No emails go out.</span></div>}

      <div className="f-split" style={{ marginTop: 18 }}>
        <div className="f-grid">
          <section className="f-panel" aria-labelledby="next">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h2 id="next">Next step</h2>
              <span className="f-demo"><Sparkles size={12} aria-hidden="true" /> AI prepares · you approve</span>
            </div>
            {stopped ? (
              <div className="f-empty"><b>Stopped.</b>{l.name} opted out. No more messages will go out.</div>
            ) : !pending ? (
              <div className="f-empty" style={{ padding: "30px 10px" }}>
                <b>Nothing waiting.</b>
                {holdout ? "This person is in the holdout group, so they get no Night 2 reminder. That is on purpose, to measure the reminder honestly." : l.marketingPaused ? `Journey paused: ${l.pauseReason ?? "paused"}.` : "Move the demo clock below to prepare the next message."}
              </div>
            ) : (
              <>
                <div className="f-why" style={{ marginTop: 14 }}>
                  <Lightbulb size={17} style={{ flex: "none", marginTop: 1 }} aria-hidden="true" />
                  <span><b>Why this was prepared:</b> {KIND_WORDS[pending.kind] ?? pending.kind} for {ROUTE_WORDS[l.route]?.toLowerCase() ?? l.route}. {l.routeReason}</span>
                </div>
                <article className="f-letter" style={{ marginTop: 14 }} aria-label="Prepared message preview">
                  <span className="f-notsent"><Clock size={12} aria-hidden="true" /> Not sent yet</span>
                  <div className="f-small" style={{ color: "#6b6590", marginBottom: 8 }}>{pending.channel === "email" ? "Email" : "WhatsApp"} to {l.email} · {KIND_WORDS[pending.kind] ?? pending.kind}{pending.scheduledFor ? ` · planned ${pending.scheduledFor}` : pending.kind === "night_2" ? ` · planned ${reminderTime(l.bedtime)}` : ""}</div>
                  {pending.subject && <h3 className="subj">{pending.subject}</h3>}
                  {editing ? <textarea aria-label="Edit the draft" value={draft} onChange={(e) => setDraft(e.target.value)} /> : <p>{pending.body}</p>}
                  <p className="f-small" style={{ color: pending.claimCheckPassed ? "#2f7a63" : "#a43b2a", marginTop: 12 }}>{pending.claimCheckPassed ? "✓ " : "✕ "}{pending.claimCheckReason}</p>
                </article>
                {!canApprove && <p className="f-small" style={{ marginTop: 10 }}>{!l.doubleOptInConfirmed ? "Approve unlocks once they confirm email updates from their welcome email." : "Marketing is paused for this person."}</p>}
                <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
                  {editing ? (
                    <>
                      <button className="f-btn gold" disabled={busy || !canApprove} onClick={() => act("Edited and approved.", async () => { await api(`/api/messages/${pending.id}/decide`, "POST", { decision: "edited_approved", editedBody: draft, reason: "Founder edit" }); setEditing(false); })}><Check size={15} aria-hidden="true" /> Approve my edit</button>
                      <button className="f-btn ghost" onClick={() => setEditing(false)}>Cancel edit</button>
                      <span className="f-small" style={{ alignSelf: "center" }}>You can remove or reorder lines. New lines must come from the approved library.</span>
                    </>
                  ) : (
                    <>
                      <button className="f-btn gold" disabled={busy || !canApprove} onClick={() => act("Approved. See Messages for the delivery result.", () => api(`/api/messages/${pending.id}/decide`, "POST", { decision: "approved" }))}><Check size={15} aria-hidden="true" /> Approve and send</button>
                      <button className="f-btn lilac" disabled={busy} onClick={() => act("Held. Nothing was sent.", () => api(`/api/messages/${pending.id}/decide`, "POST", { decision: "rejected", reason: "Held for now by founder" }))}><X size={15} aria-hidden="true" /> Hold for now</button>
                      <button className="f-btn ghost" disabled={busy || !canApprove} onClick={() => { setDraft(pending.body); setEditing(true); }}>Edit first</button>
                    </>
                  )}
                </div>
              </>
            )}
          </section>

          <section className="f-panel" aria-labelledby="reply">
            <h2 id="reply">Night 2 reply</h2>
            {nightReply ? (
              <div style={{ marginTop: 12 }}>
                <p className="f-own lg" style={{ margin: 0 }}>“{nightReply.text}”</p>
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  <span className="f-tag plain">About: {nightReply.touchpoint.replaceAll("_", " ")}</span>
                  <span className={"f-tag " + (nightReply.sentiment === "negative" ? "rose" : nightReply.sentiment === "positive" ? "mint" : "grey")}>{nightReply.sentiment}</span>
                  <span className="f-tag plain">Reorder chance {nightReply.reorderLikelihood}%</span>
                  {l.marketingPaused && !stopped && <span className="f-tag lilac">Journey paused</span>}
                  {stopped && <span className="f-tag grey">Stopped · no more messages</span>}
                </div>
                <p className="f-small" style={{ marginTop: 10 }}>{nightReply.aiReason}</p>
              </div>
            ) : <p className="f-muted" style={{ marginTop: 10 }}>No reply yet.</p>}
          </section>

          <section className="f-panel" aria-labelledby="clock">
            <h2 id="clock">Demo clock</h2>
            <p className="f-small" style={{ margin: "6px 0 12px" }}>Simulated time. It prepares the message for that day so you can live the journey in two minutes. Nothing is sent until you approve. Night 2 needs the first order, so press Mark as buyer first.</p>
            <div className="f-filters">
              {(["launch_day", "night_2", "week_1", "reorder"] as const).map((s) => (
                <button key={s} className="f-btn ghost sm" disabled={busy || stopped} onClick={() => act(`Moved to ${JOURNEY_WORDS[s]}.`, () => api(`/api/leads/${l.id}/fast-forward`, "POST", { stage: s }))}><FastForward size={13} aria-hidden="true" /> {JOURNEY_WORDS[s]}</button>
              ))}
              {l.aiPending && <button className="f-btn lilac sm" disabled={busy} onClick={() => act("AI read updated.", () => api(`/api/leads/${l.id}/retry-ai`, "POST"))}>Retry AI read</button>}
            </div>
          </section>
        </div>

        <div className="f-grid">
          <section className="f-panel" aria-labelledby="about">
            <h3 id="about">About this person</h3>
            <dl className="f-kv">
              <dt>Joined</dt><dd>{istTime(l.createdAt)}</dd>
              <dt>Came from</dt><dd>{l.source}{l.mergedCount ? ` · ${l.mergedCount + 1} entries merged` : ""}</dd>
              <dt>Scorecard email</dt><dd>{l.scorecard ? deliveryWords(l.scorecard)[0] : "Not sent"}{l.scorecard?.note && <span className="f-small" style={{ display: "block" }}>{l.scorecard.note}</span>}</dd>
              <dt>Follow-up</dt><dd>{followUpWords(l)[0]}</dd>
              <dt>Bedtime</dt><dd>{to12h(l.bedtime)}</dd>
              <dt>Email</dt><dd>{l.email}</dd>
              <dt>Email permission</dt><dd className={l.emailConsent ? "f-yes" : "f-no"}>{l.emailConsent ? "Yes" : "No"}</dd>
              <dt>Confirmed updates</dt><dd className={l.doubleOptInConfirmed ? "f-yes" : "f-no"}>{l.doubleOptInConfirmed ? "Yes" : "Not yet"}</dd>
              <dt>WhatsApp</dt><dd className={l.whatsappOptIn ? "f-yes" : "f-no"}>{l.whatsappOptIn ? "Yes" : "No"}</dd>
              {l.city && <><dt>City</dt><dd>{l.city}{l.pincode ? ` · ${l.pincode}` : ""}</dd></>}
              <dt>Language</dt><dd>{l.language}</dd>
            </dl>
            {answers.length > 0 && (
              <>
                <h3 style={{ marginTop: 20 }}>Their answers</h3>
                <dl className="f-kv" style={{ gridTemplateColumns: "1fr auto" }}>
                  {answers.map((a) => <Fragment key={a.q}><dt>{a.q}</dt><dd><b>{a.a}</b></dd></Fragment>)}
                </dl>
              </>
            )}
          </section>

          <section className="f-panel" aria-labelledby="read">
            <h3 id="read">The system’s read</h3>
            <p style={{ margin: "0 0 10px", font: "500 15px/1.5 DM, sans-serif" }}><b>{ROUTE_WORDS[l.route] ?? l.route}</b>. Buying intent {l.intentScore}/100, sure {Math.round(l.confidence * 100)}%.</p>
            <ul style={{ margin: 0, paddingLeft: 18, font: "500 14px/1.5 DM, sans-serif", color: "var(--f-dim)" }}>
              {l.reasons.slice(0, 3).map((r) => <li key={r}>{r}</li>)}
            </ul>
            {l.flags.length > 0 && <div className="f-filters" style={{ marginTop: 12 }}>{l.flags.slice(0, 8).map((f) => <span key={f} className="f-tag plain">{f.replaceAll("_", " ")}</span>)}</div>}
            <p className="f-small" style={{ marginTop: 10 }}>{l.aiMode === "live_llm" ? "Read by AI" : "Read by rules"} · {l.promptVersion}{l.aiPending ? " · AI read pending" : ""}</p>
          </section>

          <section className="f-panel" aria-labelledby="time">
            <h3 id="time">Journey timeline</h3>
            <ol className="f-time" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {d.events.slice(0, 14).map((e) => (
                <li key={e.id} style={{ ["--dot" as string]: DOT[e.actor] ?? "#8f8eb3" }}>
                  <span>{e.summary}</span>
                  <span className="f-small">{ago(e.createdAt)}</span>
                </li>
              ))}
            </ol>
            <h3 style={{ marginTop: 18 }}>Messages</h3>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
              {d.messages.slice(0, 8).map((m) => (
                <li key={m.id} className="f-small" style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <span style={{ color: "var(--f-text)" }}>{KIND_WORDS[m.kind] ?? m.kind}</span>
                  <span style={{ textAlign: "right" }}>{deliveryWords({ ...m, note: m.deliveryNote })[0]}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="f-panel">
            {confirmDelete ? (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span className="f-small">Delete all of {l.name}’s data? This cannot be undone.</span>
                <button className="f-btn rose sm" disabled={busy} onClick={() => act("Data deleted.", async () => { await api(`/api/leads/${l.id}`, "DELETE"); setMissing(true); })}>Yes, delete</button>
                <button className="f-btn ghost sm" onClick={() => setConfirmDelete(false)}>Keep</button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {l.needsHumanReview && !l.resolvedAt && <button className="f-btn ghost sm" disabled={busy} onClick={() => act("Marked as reviewed.", () => api(`/api/leads/${l.id}`, "PATCH", { needsHumanReview: false, resolvedBy: "Kanav" }))}><Check size={13} aria-hidden="true" /> Mark reviewed</button>}
                <button className="f-btn ghost sm" onClick={() => setConfirmDelete(true)}><Trash2 size={13} aria-hidden="true" /> Delete their data</button>
              </div>
            )}
          </section>
        </div>
      </div>
      {toast && <div className="f-toast" role="status">{toast}</div>}
    </FounderShell>
  );
}
