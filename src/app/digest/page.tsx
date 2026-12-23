"use client";

import { useState, useEffect, useCallback } from "react";
import { FounderShell } from "@/components/FounderShell";
import { ActorBadge } from "@/components/Badge";
import { TOUCHPOINT_LABELS, type TouchpointId } from "@/lib/domain/catalog";
import { RefreshCw, Sparkles, MessageSquareWarning } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

interface DigestData {
  generatedAt: string; seedCount:number; localCount:number;
  mode: string;provider?:string;
  headline: string;
  summary: string;
  intentMix: Array<{ bucket: string; count: number }>;
  topArchetypes: Array<{ name: string; count: number; highIntentPct: number }>;
  topProducts: Array<{ name: string; count: number }>;
  complaintsByTouchpoint: Array<{
    touchpoint: TouchpointId;
    count: number;
    quotes: string[];
  }>;
  learnedThisWeek: string[];
  nextWeekExperiments: Array<{ title: string; hypothesis: string; metric: string }>;
}

export default function DigestPage() {
  const [digest, setDigest] = useState<DigestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [regen, setRegen] = useState(false);

  const load = useCallback(async (force = false) => {
    if (force) setRegen(true);
    const res = await fetch(force ? "/api/digest" : "/api/digest", {
      method: force ? "POST" : "GET",
      cache: "no-store",
    });
    if (res.ok) setDigest(await res.json());
    setLoading(false);
    setRegen(false);
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  return (
    <FounderShell wide>
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-2">
              <ActorBadge actor={digest?.mode==="live_llm"?"ai":"rule"} label="Weekly founder memo" />
              {digest && <span className="font-mono text-[11px] text-[#BBB6D4]">{digest.provider||digest.mode}</span>}
            </div>
            <h1 className="font-serif text-4xl text-[#FFF6E7]">Weekly Founder Digest</h1>
            <p className="text-sm text-[#CBC6DE]">
              Last seven days · {digest?.localCount??0} local sign-ups and {digest?.seedCount??0} simulated sign-ups. Quotes are labelled by source.
            </p>
          </div>
          <button
            type="button"
            disabled={regen}
            onClick={() => load(true)}
            className="inline-flex items-center gap-2 rounded-full bg-[#F3CD87] px-4 py-2 text-xs font-semibold text-[#0C0A21] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${regen ? "animate-spin" : ""}`} />
            Regenerate from live DB
          </button>
        </div>

        {loading || !digest ? (
          <div className="py-16 text-center text-sm text-[#BBB6D4]">Compiling weekly digest…</div>
        ) : (
          <>
            <section className="card-night rounded-3xl p-6 sm:p-8 space-y-3">
              <div className="flex items-center gap-2 text-xs text-[#F8D89B]">
                <Sparkles className="h-4 w-4" /> Kanav&apos;s Monday memo
              </div>
              <h2 className="font-serif text-3xl text-[#FFF6E7]">{digest.headline}</h2>
              <p className="text-sm text-[#DDD9EE] leading-relaxed max-w-4xl">{digest.summary}</p>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-6 card-night rounded-3xl p-6 space-y-4">
                <h3 className="font-serif text-2xl text-[#FFF6E7]">Intent mix</h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={digest.intentMix}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(244,232,214,0.08)" />
                      <XAxis dataKey="bucket" stroke="#BBB6D4" fontSize={12} />
                      <YAxis stroke="#BBB6D4" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          background: "#191637",
                          border: "1px solid rgba(244,232,214,0.18)",
                          borderRadius: "12px",
                          color: "#FFF6E7",
                        }}
                      />
                      <Bar dataKey="count" fill="#F3CD87" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="lg:col-span-6 card-night rounded-3xl p-6 space-y-4">
                <h3 className="font-serif text-2xl text-[#FFF6E7]">Best archetypes &amp; products</h3>
                <div className="space-y-2.5">
                  {digest.topArchetypes.map((a) => (
                    <div key={a.name} className="flex items-center justify-between text-xs rounded-xl bg-[#12102C] border border-[#F4E8D6]/8 px-3.5 py-2.5">
                      <span className="text-[#FFF6E7] font-medium">{a.name}</span>
                      <span className="font-mono text-[#BCE5D4]">
                        {a.count} leads · {a.highIntentPct}% high intent
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  {digest.topProducts.map((p) => (
                    <span key={p.name} className="rounded-full border border-[#F3CD87]/30 bg-[#F3CD87]/10 px-3 py-1 text-xs text-[#F8D89B]">
                      {p.name}: {p.count}
                    </span>
                  ))}
                </div>
              </section>
            </div>

            <section className="card-night rounded-3xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#F2A799]">
                <MessageSquareWarning className="h-5 w-5" />
                <h3 className="font-serif text-2xl text-[#FFF6E7]">Where people ran into trouble</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {digest.complaintsByTouchpoint.map((c) => (
                  <div key={c.touchpoint} className="rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C] p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#FFF6E7]">
                        {TOUCHPOINT_LABELS[c.touchpoint] ?? c.touchpoint}
                      </span>
                      <span className="font-mono text-[#F2A799]">{c.count} issue{c.count === 1 ? "" : "s"}</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-[#DDD9EE]">
                      {c.quotes.map((q, i) => (
                        <li key={i} className="italic">&ldquo;{q}&rdquo;</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-5 card-night rounded-3xl p-6 space-y-3">
                <h3 className="font-serif text-2xl text-[#FFF6E7]">What the system learned</h3>
                <ul className="space-y-2 text-sm text-[#EDE3D6]">
                  {digest.learnedThisWeek.map((item, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-[#9FD1BC]">•</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="lg:col-span-7 card-night rounded-3xl p-6 space-y-4">
                <h3 className="font-serif text-2xl text-[#FFF6E7]">3 experiments for next week</h3>
                <div className="space-y-3">
                  {digest.nextWeekExperiments.map((exp, i) => (
                    <div key={i} className="rounded-2xl border border-[#F3CD87]/25 bg-[#12102C] p-4 space-y-1">
                      <div className="font-medium text-sm text-[#F8D89B]">
                        {i + 1}. {exp.title}
                      </div>
                      <p className="text-xs text-[#DDD9EE]">{exp.hypothesis}</p>
                      <div className="text-[11px] font-mono text-[#9FD1BC]">Metric: {exp.metric}</div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
      </div>
    </FounderShell>
  );
}
