"use client";
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FounderShell } from "@/components/founder/FounderShell";
import { useDesk } from "@/components/founder/useDesk";
import { STAGE_LABEL, stageOf, deliveryWords, followUpWords, istTime, JOURNEY_WORDS, ROUTE_WORDS, type StageKey } from "@/lib/ui/stage";
import { quoteOf } from "@/lib/ui/ritual";

const FILTERS: ("all" | StageKey)[] = ["all", "new", "waiting", "review", "journey", "holdout", "paused", "blocked", "buyer", "opted_out"];
/** The dashboard's funnel lines link here. These groups are counted differently from the stage tags. */
const GROUP_WORDS: Record<string, string> = { qualified: "Qualified", review: "Needs a look", paused: "Paused", blocked: "Blocked", opted_out: "Opted out", test: "Our own tests" };

function People() {
  const router = useRouter();
  const params = useSearchParams();
  const [stage, setStage] = useState<"all" | StageKey>((params.get("stage") as StageKey) || "all");
  const [group, setGroup] = useState(() => { const g = params.get("group") ?? ""; return g in GROUP_WORDS ? g : ""; });
  const [realOnly, setRealOnly] = useState(true);
  const [q, setQ] = useState("");
  const { leads, error } = useDesk(realOnly);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (leads ?? []).filter((l) => (!group || l.category === group) && (stage === "all" || stageOf(l) === stage) && (!n || [l.name, l.email, l.openAnswer, l.city ?? ""].some((x) => x.toLowerCase().includes(n))));
  }, [leads, stage, group, q]);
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
          {group && <button className="f-filter" aria-pressed onClick={() => setGroup("")} aria-label={`Clear group ${GROUP_WORDS[group]}`}>{GROUP_WORDS[group]} ✕</button>}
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
        {error && <div className="f-why" role="alert">{error}</div>}
        {!leads ? (
          <div className="f-grid" style={{ padding: 12 }}>{[0, 1, 2, 3].map((i) => <div key={i} className="f-skel" style={{ height: 52 }} />)}</div>
        ) : rows.length === 0 ? (
          <div className="f-empty"><b>No one here yet.</b>Try another stage, or take the sleep check yourself to see a new person arrive.</div>
        ) : (
          <table className="f-table f-people-table">
            <thead><tr><th>Name</th><th>Score</th><th>In their own words</th><th>Route</th><th>Emails</th><th>Joined</th><th>Stage</th></tr></thead>
            <tbody>
              {rows.map((l) => {
                const [label, tone] = STAGE_LABEL[stageOf(l)];
                const scorecard = l.scorecard ? deliveryWords(l.scorecard)[0] : "Not sent";
                return (
                  <tr key={l.id} tabIndex={0} onClick={() => router.push(`/people/${l.publicToken}`)} onKeyDown={(e) => { if (e.key === "Enter") router.push(`/people/${l.publicToken}`); }}>
                    <td><b>{l.name}</b><div className="f-small">{l.isSeed ? "Sample person" : `${l.source}${l.isTest ? " · our test" : ""}${l.mergedCount ? ` · ${l.mergedCount + 1} entries` : ""}`}</div></td>
                    <td><span className="f-score">{l.sleepScore}</span><div className="f-small" style={{ marginTop: 4, whiteSpace: "nowrap" }}>Intent {l.intentScore}</div></td>
                    <td style={{ maxWidth: 300 }}><span className="f-own">{l.openAnswer ? `“${quoteOf(l.openAnswer, 90)}”` : <span className="f-small">No words shared</span>}</span></td>
                    <td className="f-muted">{ROUTE_WORDS[l.route] ?? l.route}<div className="f-small">{l.emailConsent ? "Email allowed" : "No email permission"}</div></td>
                    <td className="f-muted">Scorecard: {scorecard}<div className="f-small">Follow-up: {followUpWords(l)[0]}</div></td>
                    <td className="f-muted">{istTime(l.createdAt)}</td>
                    <td><span className={"f-tag " + tone}>{label}</span>{stageOf(l) === "journey" && <div className="f-small" style={{ marginTop: 4 }}>{JOURNEY_WORDS[l.journeyStage] ?? l.journeyStage}</div>}{l.blockedReasons.length > 0 && <div className="f-small" style={{ marginTop: 4 }}>{l.blockedReasons.join(". ")}</div>}</td>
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
