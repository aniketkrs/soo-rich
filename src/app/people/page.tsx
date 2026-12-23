"use client";
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FounderShell } from "@/components/founder/FounderShell";
import { useDesk } from "@/components/founder/useDesk";
import { STAGE_LABEL, stageOf, JOURNEY_WORDS, type StageKey } from "@/lib/ui/stage";
import { quoteOf, to12h } from "@/lib/ui/ritual";

const FILTERS: ("all" | StageKey)[] = ["all", "new", "waiting", "review", "journey", "holdout", "paused", "buyer", "opted_out"];

function People() {
  const router = useRouter();
  const params = useSearchParams();
  const [stage, setStage] = useState<"all" | StageKey>((params.get("stage") as StageKey) || "all");
  const [realOnly, setRealOnly] = useState(false);
  const [q, setQ] = useState("");
  const { leads, error } = useDesk(realOnly);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (leads ?? []).filter((l) => (stage === "all" || stageOf(l) === stage) && (!n || [l.name, l.email, l.openAnswer, l.city ?? ""].some((x) => x.toLowerCase().includes(n))));
  }, [leads, stage, q]);
  return (
    <FounderShell>
      <header className="f-head">
        <div>
          <div className="f-eyebrow">People</div>
          <h1>Everyone who took the sleep check</h1>
          <p>Open a person to read their words, see what the system prepared, and decide.</p>
        </div>
        <input className="f-search" type="search" placeholder="Search name, email or words" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
      </header>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div className="f-filters" role="group" aria-label="Filter by stage">
          {FILTERS.map((f) => (
            <button key={f} className="f-filter" aria-pressed={stage === f} onClick={() => setStage(f)}>{f === "all" ? "All stages" : STAGE_LABEL[f][0]}</button>
          ))}
        </div>
        <div className="f-filters">
          <button className="f-filter" aria-pressed={!realOnly} onClick={() => setRealOnly(false)}>With sample people</button>
          <button className="f-filter" aria-pressed={realOnly} onClick={() => setRealOnly(true)}>Only real sign-ups</button>
        </div>
      </div>
      <section className="f-panel" style={{ padding: "10px 8px" }}>
        {error && <div className="f-why" role="alert">Could not load people. Trying again.</div>}
        {!leads ? (
          <div className="f-grid" style={{ padding: 12 }}>{[0, 1, 2, 3].map((i) => <div key={i} className="f-skel" style={{ height: 52 }} />)}</div>
        ) : rows.length === 0 ? (
          <div className="f-empty"><b>No one here yet.</b>Try another stage, or take the sleep check yourself to see a new person arrive.</div>
        ) : (
          <table className="f-table f-people-table">
            <thead><tr><th>Name</th><th>Score</th><th>In their own words</th><th>Bedtime</th><th>Joined</th><th>Stage</th></tr></thead>
            <tbody>
              {rows.map((l) => {
                const [label, tone] = STAGE_LABEL[stageOf(l)];
                return (
                  <tr key={l.id} tabIndex={0} onClick={() => router.push(`/people/${l.publicToken}`)} onKeyDown={(e) => { if (e.key === "Enter") router.push(`/people/${l.publicToken}`); }}>
                    <td><b>{l.name}</b>{l.isSeed && <div className="f-small">Sample person</div>}</td>
                    <td><span className="f-score">{l.sleepScore}</span></td>
                    <td style={{ maxWidth: 420 }}><span className="f-own">{l.openAnswer ? `“${quoteOf(l.openAnswer, 90)}”` : <span className="f-small">No words shared</span>}</span></td>
                    <td className="f-muted">{l.bedtime ? to12h(l.bedtime) : "–"}</td>
                    <td className="f-muted">{new Date(l.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</td>
                    <td><span className={"f-tag " + tone}>{label}</span>{stageOf(l) === "journey" && <div className="f-small" style={{ marginTop: 4 }}>{JOURNEY_WORDS[l.journeyStage] ?? l.journeyStage}</div>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      {leads && <p className="f-small" style={{ marginTop: 10 }}>{rows.length} of {leads.length} people</p>}
    </FounderShell>
  );
}

export default function PeoplePage() {
  return <Suspense fallback={null}><People /></Suspense>;
}
