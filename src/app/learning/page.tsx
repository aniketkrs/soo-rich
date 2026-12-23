"use client";

import { useState, useEffect, useCallback } from "react";
import { FounderShell } from "@/components/FounderShell";
import { ActorBadge } from "@/components/Badge";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  TrendingUp,
  Target,
  FlaskConical,
  GitBranch,
  AlertTriangle,
  RotateCcw,
  Check,
  Play,
} from "lucide-react";
import { ARCHETYPES, type ArchetypeId } from "@/lib/domain/catalog";
import { formatShortDate } from "@/lib/utils";

interface LearningPayload {
  weeklyTrend: Array<{
    week: string;
    approvedWithoutEditPct: number;
    agreementPct: number;
    leads: number;
    highIntentPct: number;
  }>;
  feedbackExamples: Array<{
    id: string;
    archetype: string;
    language: string;
    inputContext: string;
    approvedMessage: string;
    feedbackType: string;
    reason: string;
    embeddingMode: string;
    createdAt: string;
  }>;
  thresholdSuggestion: {
    currentFoundingMin: number;
    suggestedFoundingMin: number;
    currentNurtureMin: number;
    suggestedNurtureMin: number;
    currentPrecision: number;
    currentRecall: number;
    suggestedPrecision: number;
    suggestedRecall: number;
    tradeoffSummary: string;
    shouldChange: boolean;
    totalLeads: number;
    totalBuyers: number;
  };
  prompts: Array<{
    systemPrompt:string;measured:boolean;
    id: string;
    task: string;
    version: string;
    label: string;
    summary: string;
    isActive: boolean;
    evalPrecision: number | null;
    evalRecall: number | null;
    evalAgreement: number | null;
    evalSafetyRecall: number | null;
    approvedBy: string | null;
  }>;
  evalCaseCount: number;
  bandits: Array<{
    archetype: ArchetypeId;
    verdict: string;
    hasClearWinner: boolean;
    winnerId: string | null;
    variants: Array<{
      id: string;
      label: string;
      isHoldout: boolean;
      sends: number;
      conversions: number;
      optOuts: number;
      complaints: number;
      pausedForSafety: boolean;
      suggestedWeightPct: number;
      conversionRatePct: number;
      safetyRatePct: number;
    }>;
  }>;
  drift: {
    hasDrift: boolean;
    scoreMeanDelta: number;
    scoreStdDelta: number;
    languageShiftPct: number;
    prevMean: number;
    currMean: number;
    prevLangMix: Record<string, number>;
    currLangMix: Record<string, number>;
    alerts: string[];
  };
  timeline: Array<{ at: string; loop: string; title: string; detail: string }>;
}

export default function LearningPage() {
  const [data, setData] = useState<LearningPayload | null>(null);
  const [candidate,setCandidate]=useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/learning", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function acceptThreshold() {
    if (!data) return;
    setBusy("threshold");
    const res = await fetch("/api/learning/thresholds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        foundingMinScore: data.thresholdSuggestion.suggestedFoundingMin,
        nurtureMinScore: data.thresholdSuggestion.suggestedNurtureMin,
      }),
    });
    const j = await res.json();
    setBusy(null);
    setNotice(j.message || "Threshold updated.");
    await load();
  }

  async function runEval(promptId: string) {
    setBusy(`eval-${promptId}`);
    const res = await fetch("/api/learning/eval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(promptId?{promptId}:{candidate}),
    });
    const j = await res.json();
    setBusy(null);
    setNotice(j.error || j.message || "Evaluation finished.");
    await load();
  }

  async function promotePrompt(promptId: string, forceRollback = false) {
    setBusy(`promo-${promptId}`);
    const res = await fetch("/api/learning/prompts/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ promptId, rollback: forceRollback }),
    });
    const j = await res.json();
    setBusy(null);
    setNotice(j.message || j.error || "Updated prompt version.");
    await load();
  }

  return (
    <FounderShell wide>
      <div className="space-y-8">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <ActorBadge actor="ai" label="System suggests" />
            <ActorBadge actor="human" label="Founder accepts · no AI self-promotion" />
          </div>
          <h1 className="font-serif text-4xl sm:text-[44px] leading-[1.06] text-[#FFF6E7]">How the System Learned</h1>
          <p className="text-sm text-[#CBC6DE]">
            Four weeks of simulated history sit alongside local decisions. Message approvals (Loop 1) and buyer outcomes (Loop 2) stay separate. The founder signs off on changes to scores and prompts.
          </p>
        </div>

        {notice && (
          <div className="rounded-2xl border border-[#9FD1BC]/40 bg-[#9FD1BC]/12 px-4 py-3 text-sm text-[#BCE5D4]">
            {notice}
          </div>
        )}

        {!data ? (
          <div className="py-16 text-center text-sm text-[#BBB6D4]">Loading 4-week learning history…</div>
        ) : (
          <>
            {/* Drift Alarm Banner */}
            <section
              className={`rounded-3xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                data.drift.hasDrift
                  ? "border-[#E07A68]/45 bg-[#E07A68]/10"
                  : "border-[#9FD1BC]/30 bg-[#9FD1BC]/8"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-[#F2A799]">
                  <AlertTriangle className="h-4 w-4" />
                  Drift alarm · last 7 days vs previous 7 · includes simulations
                </div>
                <div className="text-sm text-[#FFF6E7]">
                  {data.drift.hasDrift
                    ? data.drift.alerts.join(" · ")
                    : `Stable — mean ${data.drift.prevMean} → ${data.drift.currMean}, language shift ${data.drift.languageShiftPct} pts.`}
                </div>
                <div className="text-[11px] font-mono text-[#CBC6DE]">
                  Hinglish: {data.drift.prevLangMix.hinglish ?? 0}% → {data.drift.currLangMix.hinglish ?? 0}% · Hindi: {data.drift.prevLangMix.hi ?? 0}% → {data.drift.currLangMix.hi ?? 0}%
                </div>
              </div>
              <div className="font-mono text-xs rounded-full border border-[#F4E8D6]/14 px-3 py-1 text-[#FFF6E7] shrink-0">
                Mean {data.drift.scoreMeanDelta >= 0 ? `+${data.drift.scoreMeanDelta}` : data.drift.scoreMeanDelta} pts
              </div>
            </section>

            {/* Loop 1: Founder Feedback + Chart */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 card-night rounded-3xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#F3CD87] font-medium">
                      <TrendingUp className="h-4 w-4" /> Loop 1 · Founder feedback
                    </div>
                    <h2 className="font-serif text-2xl text-[#FFF6E7]">Approved without edits (%)</h2>
                  </div>
                  <span className="font-mono text-2xl text-[#BCE5D4]">
                    {data.weeklyTrend[data.weeklyTrend.length - 1]?.approvedWithoutEditPct ?? 0}%
                  </span>
                </div>
                <p className="text-xs text-[#BBB6D4]">
                  The chart starts with four simulated weeks. Drafts retrieve up to three similar approvals. Rejections stay out.
                </p>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.weeklyTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(244,232,214,0.08)" />
                      <XAxis dataKey="week" stroke="#BBB6D4" fontSize={12} />
                      <YAxis domain={[30, 100]} stroke="#BBB6D4" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          background: "#191637",
                          border: "1px solid rgba(244,232,214,0.18)",
                          borderRadius: "12px",
                          color: "#FFF6E7",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="approvedWithoutEditPct"
                        name="Approved w/o edits %"
                        stroke="#F3CD87"
                        fill="rgba(212,163,115,0.22)"
                        strokeWidth={2.5}
                      />
                      <Area
                        type="monotone"
                        dataKey="agreementPct"
                        name="AI vs founder agreement %"
                        stroke="#9FD1BC"
                        fill="rgba(159,209,188,0.12)"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 card-night rounded-3xl p-6 space-y-3">
                <h3 className="font-serif text-xl text-[#FFF6E7]">
                  Saved example memory ({data.feedbackExamples.length})
                </h3>
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {data.feedbackExamples.slice(0, 8).map((fx) => (
                    <div key={fx.id} className="rounded-xl border border-[#F4E8D6]/10 bg-[#12102C] p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-mono text-[#D2C6EA]">{fx.archetype} · {fx.language}</span>
                        <span className={fx.feedbackType === "rejected" ? "text-[#F2A799]" : "text-[#BCE5D4]"}>
                          {fx.feedbackType.replaceAll("_", " ")}
                        </span>
                      </div>
                      <p className="text-[#EDE3D6] line-clamp-2">{fx.approvedMessage}</p>
                      <div className="text-[#B6B1CE]">{fx.reason}</div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Loop 2: Truth Outcomes -> Threshold Suggestion */}
            <section className="card-night rounded-3xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#9FD1BC] font-medium">
                    <Target className="h-4 w-4" /> Loop 2 · Truth (buyers → cut-offs)
                  </div>
                  <h2 className="font-serif text-2xl text-[#FFF6E7]">Weekly threshold check</h2>
                </div>
                <div className="font-mono text-xs text-[#CBC6DE]">
                  {data.thresholdSuggestion.totalBuyers} buyer outcomes across {data.thresholdSuggestion.totalLeads} scored leads
                </div>
              </div>

              <div className="rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-sm text-[#FFF6E7] font-medium">
                    Current Founding cut-off:{" "}
                    <span className="font-mono text-[#F8D89B]">{data.thresholdSuggestion.currentFoundingMin}</span>
                    {data.thresholdSuggestion.shouldChange && (
                      <>
                        {" "}→ Suggested:{" "}
                        <span className="font-mono text-[#BCE5D4]">{data.thresholdSuggestion.suggestedFoundingMin}</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-[#CBC6DE] leading-relaxed">
                    {data.thresholdSuggestion.tradeoffSummary}
                  </p>
                </div>
                {data.thresholdSuggestion.shouldChange && (
                  <button
                    type="button"
                    disabled={busy === "threshold"}
                    onClick={acceptThreshold}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F3CD87] px-4 py-2 text-xs font-semibold text-[#0C0A21] shrink-0 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" /> Accept {data.thresholdSuggestion.suggestedFoundingMin} cut-off
                  </button>
                )}
              </div>
            </section>

            {/* Loop 3: Prompt Evaluation (60 cases) */}
            <section className="card-night rounded-3xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#D2C6EA] font-medium">
                    <GitBranch className="h-4 w-4" /> Loop 3 · Prompt evaluation ({data.evalCaseCount} hand-labelled test cases)
                  </div>
                  <h2 className="font-serif text-2xl text-[#FFF6E7]">Version history &amp; rollback</h2>
                </div>
                <span className="text-xs text-[#BBB6D4]">
                  Use synthetic cases only. Cloud evaluation uses quota. Scores start as simulations. Retest marks a measured local run. Promotion needs better agreement, stable safety and founder approval.
                </span>
              </div>

              <details className="text-sm text-[#CBC6DE]"><summary className="cursor-pointer">Create and test a prompt version</summary>
                <textarea aria-label="New intent prompt" className="w-full border rounded-lg p-3 my-3" rows={8} value={candidate} onChange={e=>setCandidate(e.target.value)} maxLength={6000}/>
                <button className="p-3 rounded-full bg-white/10" onClick={()=>setCandidate(data.prompts.find(p=>p.isActive&&p.task==="intent")?.systemPrompt||"")}>Copy active prompt</button>
                <button className="p-3 rounded-full text-[#F3CD87]" onClick={()=>runEval("")} disabled={!!busy||candidate.trim().length<30}>Save & evaluate on 60 cases</button>
              </details>
              {busy?.startsWith("eval-") && <p role="status">Evaluating the prompt locally. A full run may take several minutes.</p>}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#F4E8D6]/10 text-[#BBB6D4]">
                    <tr>
                      <th className="py-2.5 pr-4">Prompt version</th>
                      <th className="py-2.5 px-3">Precision</th>
                      <th className="py-2.5 px-3">Recall</th>
                      <th className="py-2.5 px-3">Agreement</th>
                      <th className="py-2.5 px-3">Safety recall</th>
                      <th className="py-2.5 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F4E8D6]/8">
                    {data.prompts
                      .filter((p) => p.task === "intent")
                      .map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 pr-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[#FFF6E7] font-medium">{p.version}</span>
                              {p.isActive && (
                                <span className="rounded-full bg-[#9FD1BC]/18 text-[#BCE5D4] px-2 py-0.5 text-[10px]">
                                  Active
                                </span>
                              )}
                              <span className="rounded-full border border-[#F4E8D6]/14 bg-[#FFF6E7]/6 text-[#BBB6D4] px-2 py-0.5 font-mono text-[9px] uppercase">
                                {p.measured ? "Measured" : "Simulated"}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#B6B1CE] mt-0.5 max-w-md">{p.summary}</div>
                          </td>
                          <td className="py-3 px-3 font-mono text-[#EDE3D6]">
                            {p.evalPrecision != null ? `${p.evalPrecision}%` : "—"}
                          </td>
                          <td className="py-3 px-3 font-mono text-[#EDE3D6]">
                            {p.evalRecall != null ? `${p.evalRecall}%` : "—"}
                          </td>
                          <td className="py-3 px-3 font-mono text-[#F8D89B]">
                            {p.evalAgreement != null ? `${p.evalAgreement}%` : "—"}
                          </td>
                          <td className="py-3 px-3 font-mono text-[#BCE5D4]">
                            {p.evalSafetyRecall != null ? `${p.evalSafetyRecall}%` : "—"}
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              disabled={busy === `eval-${p.id}`}
                              onClick={() => runEval(p.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#B8A7D9]/40 px-2.5 py-1 text-[11px] text-[#D2C6EA] cursor-pointer"
                            >
                              <Play className="h-3 w-3" /> {p.measured?"Retest":"Run eval"}
                            </button>
                            {!p.isActive && (
                              <button
                                type="button"
                                onClick={() => promotePrompt(p.id, Boolean(p.approvedBy))}
                                className="inline-flex items-center gap-1 rounded-full border border-[#F3CD87]/40 px-2.5 py-1 text-[11px] text-[#F8D89B] cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" /> {p.approvedBy?"Restore":"Approve version"}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Loop 4: Bandit Message Experiments */}
            <section className="space-y-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#F3CD87] font-medium">
                  <FlaskConical className="h-4 w-4" /> Loop 4 · Message experiments (simple bandit + 10% holdout)
                </div>
                <h2 className="font-serif text-2xl text-[#FFF6E7]">Night 2 nudge variants by archetype</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.bandits.map((b) => (
                  <div key={b.archetype} className="card-night rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-serif text-xl text-[#FFF6E7]">
                        {ARCHETYPES[b.archetype]?.name ?? b.archetype}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                          b.hasClearWinner
                            ? "bg-[#9FD1BC]/18 text-[#BCE5D4]"
                            : "bg-[#FFF6E7]/10 text-[#D2CDE4]"
                        }`}
                      >
                        {b.hasClearWinner ? "Winner shifting" : "Inconclusive · no clear winner"}
                      </span>
                    </div>
                    <p className="text-xs text-[#CBC6DE]">{b.verdict}</p>
                    <div className="space-y-2.5">
                      {b.variants.map((v) => (
                        <div key={v.id} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className={v.pausedForSafety ? "text-[#F2A799] line-through" : "text-[#EDE3D6]"}>
                              {v.label}
                              {v.pausedForSafety && " (auto-paused)"}
                            </span>
                            <span className="font-mono text-[11px] text-[#BBB6D4]">
                              {v.conversionRatePct}% ({v.conversions}/{v.sends}) · {v.suggestedWeightPct}% traffic
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#FFF6E7]/8 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                v.pausedForSafety
                                  ? "bg-[#E07A68]/60"
                                  : v.isHoldout
                                    ? "bg-[#B1ABC9]"
                                    : v.id === b.winnerId
                                      ? "bg-[#9FD1BC]"
                                      : "bg-[#F3CD87]"
                              }`}
                              style={{ width: `${Math.max(4, v.suggestedWeightPct)}%` }}
                            />
                          </div>
                          {(v.optOuts > 0 || v.complaints > 0) && (
                            <div className="text-[10px] text-[#F2A799]">
                              {v.optOuts} opt-out(s) · {v.complaints} complaint(s) ({v.safetyRatePct}%)
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 4-week Learning Timeline */}
            <section className="card-night rounded-3xl p-6 space-y-4">
              <h2 className="font-serif text-2xl text-[#FFF6E7]">4-week learning timeline</h2>
              <div className="space-y-3 border-l border-[#F4E8D6]/14 pl-4 ml-1.5">
                {data.timeline.map((t, idx) => (
                  <div key={idx} className="relative space-y-0.5">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#B8A7D9] ring-4 ring-[#191637]" />
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-[#D2C6EA] font-medium">{t.loop}</span>
                      <span className="text-[#B4AECA]">{formatShortDate(t.at)}</span>
                    </div>
                    <div className="text-sm font-medium text-[#FFF6E7]">{t.title}</div>
                    <div className="text-xs text-[#CBC6DE]">{t.detail}</div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </FounderShell>
  );
}
