"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { deliveryWords, KIND_WORDS } from "@/lib/ui/stage";
import { api, type Delivery } from "./useDesk";

const PRESETS: [string, number[]][] = [["10 min (demo)", [10]], ["8 h and 12 h", [480, 720]]];

const spoken = (minutes: number) => minutes < 60 ? `${minutes} min` : `${Number((minutes / 60).toFixed(1))} h`;

export function FollowUpPanel({ deliveries, loading }: { deliveries: Delivery[]; loading: boolean }) {
  const [minutes, setMinutes] = useState<string[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [schedulerOn, setSchedulerOn] = useState(true);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api("/api/config/follow-ups", "GET")
      .then((d) => { if (live) { setMinutes(d.minutes.map(String)); setEnabled(d.enabled); setSchedulerOn(d.schedulerOn); } })
      .catch(() => { if (live) setNote("Could not load the saved timing."); });
    return () => { live = false; };
  }, []);

  async function save(next: { enabled: boolean; minutes: number[] }, done: string) {
    setBusy(true); setNote("");
    try {
      const saved = await api("/api/config/follow-ups", "POST", next);
      setMinutes(saved.minutes.map(String)); setEnabled(saved.enabled); setNote(done);
    } catch (e) { setNote(e instanceof Error ? e.message : "Could not save the timing."); }
    finally { setBusy(false); }
  }
  const typed = (minutes ?? []).map(Number);

  return (
    <section className="f-panel" aria-labelledby="follow-ups">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <h3 id="follow-ups" style={{ margin: 0 }}>Automatic follow-ups</h3>
        {minutes && <span className={"f-tag " + (enabled && schedulerOn ? "mint" : "grey")}>{!schedulerOn ? "Scheduler off" : enabled ? "On" : "Paused"}</span>}
      </div>
      <p className="f-small">The scorecard goes out at once. Follow-ups count from the moment someone confirms email updates. The scheduler checks every five minutes and waits through sleeping hours.</p>
      {minutes && (
        <>
          <div className="f-filters" style={{ margin: "12px 0" }}>
            {PRESETS.map(([label, preset]) => (
              <button key={label} type="button" className="f-filter" aria-pressed={minutes.join() === preset.join()} disabled={busy} onClick={() => save({ enabled, minutes: preset }, `Saved: ${preset.map(spoken).join(", then ")} after confirming.`)}>{label}</button>
            ))}
          </div>
          {minutes.map((value, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0", flexWrap: "wrap" }}>
              <label className="f-small" htmlFor={`follow-up-${i}`}>Follow-up {i + 1}, minutes</label>
              <input id={`follow-up-${i}`} className="f-search" style={{ width: 92 }} type="number" min={10} max={1440} step={1} value={value} onChange={(e) => setMinutes(minutes.map((v, j) => (j === i ? e.target.value : v)))} />
              {minutes.length > 1 && <button type="button" className="f-btn ghost sm" onClick={() => setMinutes(minutes.filter((_, j) => j !== i))}>Remove</button>}
            </div>
          ))}
          <div className="f-filters">
            {minutes.length < 3 && <button type="button" className="f-btn ghost sm" onClick={() => setMinutes([...minutes, String(Math.min(1440, (typed.at(-1) || 0) + 60))])}>Add</button>}
            <button type="button" className="f-btn lilac sm" disabled={busy} onClick={() => save({ enabled, minutes: typed }, "Saved for people who confirm from now on.")}>{busy ? "Saving…" : "Save timing"}</button>
            <button type="button" className="f-btn ghost sm" disabled={busy} onClick={() => save({ enabled: !enabled, minutes: typed }, enabled ? "Paused. Nothing is sent until you turn it on." : "Follow-ups are on.")}>{enabled ? "Pause all" : "Turn on"}</button>
          </div>
        </>
      )}
      {note && <p className="f-small" role="status" style={{ marginTop: 10 }}>{note}</p>}
      <h3 style={{ marginTop: 20 }}>Recent automatic emails</h3>
      {loading ? <div className="f-skel" style={{ height: 48 }} /> : deliveries.length === 0 ? <p className="f-small">None yet.</p> : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
          {deliveries.map((d) => {
            const [words, tone] = deliveryWords(d);
            return (
              <li key={d.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <Link href={`/people/${d.publicToken}`} style={{ minWidth: 0 }}>{d.name}<span className="f-small" style={{ display: "block" }}>{KIND_WORDS[d.kind] ?? d.kind}</span></Link>
                <span className={"f-tag " + tone} title={d.note ?? undefined}>{words}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
