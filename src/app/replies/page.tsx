"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { FounderShell } from "@/components/founder/FounderShell";
import { useDesk, api, type ReplyRow } from "@/components/founder/useDesk";
import { TOUCHPOINT_LABELS, type TouchpointId } from "@/lib/domain/catalog";
import { ago } from "@/lib/ui/stage";

type F = "all" | "problems" | "questions" | "stopped" | "happy";

export default function RepliesPage() {
  const { leads, replies, reload } = useDesk(false);
  const [f, setF] = useState<F>("all");
  const [tp, setTp] = useState<"all" | TouchpointId>("all");
  const [note, setNote] = useState<string | null>(null);
  const byId = useMemo(() => new Map((leads ?? []).map((l) => [l.id, l])), [leads]);
  const rows = useMemo(() => replies.filter((r) => {
    if (tp !== "all" && r.touchpoint !== tp) return false;
    if (f === "problems") return r.isComplaint || r.isDeliveryDelay;
    if (f === "questions") return r.isSimpleQuestion;
    if (f === "stopped") return r.isStop;
    if (f === "happy") return r.sentiment === "positive";
    return true;
  }), [replies, f, tp]);

  async function update(r: ReplyRow, status: "approved" | "closed") {
    try { await api(`/api/replies/${r.id}`, "PATCH", { draftStatus: status }); setNote(status === "closed" ? "Closed. Their journey can carry on if nothing else is open." : "Answer approved. In this demo it shows as a preview, not a real message."); await reload(); }
    catch (e) { setNote(e instanceof Error ? e.message : "That did not work."); }
    setTimeout(() => setNote(null), 6000);
  }

  return (
    <FounderShell>
      <header className="f-head">
        <div>
          <div className="f-eyebrow">Replies</div>
          <h1>What people told you, in their own words</h1>
          <p>Each reply is tagged by the part of the experience it is about. A problem reply pauses that person’s journey until you close it. A stop request ends everything.</p>
        </div>
      </header>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "space-between", marginBottom: 14 }}>
        <div className="f-filters" role="group" aria-label="Filter replies">
          {([["all", "All"], ["problems", "Problems"], ["questions", "Questions"], ["stopped", "Stopped"], ["happy", "Happy"]] as [F, string][]).map(([k, v]) => <button key={k} className="f-filter" aria-pressed={f === k} onClick={() => setF(k)}>{v}</button>)}
        </div>
        <select className="f-search" style={{ width: 230 }} value={tp} onChange={(e) => setTp(e.target.value as "all" | TouchpointId)} aria-label="Part of the experience">
          <option value="all">Every part of the experience</option>
          {(Object.keys(TOUCHPOINT_LABELS) as TouchpointId[]).map((k) => <option key={k} value={k}>{TOUCHPOINT_LABELS[k]}</option>)}
        </select>
      </div>
      {!leads ? <div className="f-grid">{[0, 1, 2].map((i) => <div key={i} className="f-skel" style={{ height: 120 }} />)}</div> : rows.length === 0 ? (
        <section className="f-panel"><div className="f-empty"><b>No replies here.</b>Replies arrive after the Night 2 check-in.</div></section>
      ) : (
        <div className="f-grid">
          {rows.slice(0, 80).map((r) => {
            const l = byId.get(r.leadId);
            const problem = r.isComplaint || r.isDeliveryDelay;
            const closed = r.draftStatus === "closed";
            return (
              <article key={r.id} className="f-panel" style={{ padding: 18, borderColor: problem && !closed ? "#ffb3a755" : undefined }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                      {l ? <Link href={`/people/${l.publicToken}`} style={{ font: "600 15px DM, sans-serif" }}>{r.leadName}</Link> : <b>{r.leadName}</b>}
                      {r.isSeed && <span className="f-small">sample</span>}
                      <span className="f-tag plain">{TOUCHPOINT_LABELS[r.touchpoint as TouchpointId] ?? r.touchpoint}</span>
                      {r.isStop ? <span className="f-tag grey">Stopped · no more messages</span> : problem ? <span className="f-tag rose">{closed ? "Problem closed" : "Problem · journey paused"}</span> : r.isSimpleQuestion ? <span className="f-tag lilac">Question</span> : <span className={"f-tag " + (r.sentiment === "positive" ? "mint" : "grey")}>{r.sentiment}</span>}
                      <span className="f-small">{ago(r.createdAt)}</span>
                    </div>
                    <p className="f-own lg" style={{ margin: 0, fontSize: 19 }}>“{r.text}”</p>
                    {r.draftReply && !r.isStop && (
                      <p className="f-small" style={{ marginTop: 10 }}><b style={{ color: "var(--f-lilac)" }}>Prepared answer, not sent:</b> {r.draftReply}</p>
                    )}
                  </div>
                  {!r.isStop && !closed && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {r.draftReply && r.draftStatus === "pending" && <button className="f-btn gold sm" onClick={() => update(r, "approved")}><Check size={13} aria-hidden="true" /> Approve answer</button>}
                      {problem && <button className="f-btn lilac sm" onClick={() => update(r, "closed")}>Close problem</button>}
                    </div>
                  )}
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
