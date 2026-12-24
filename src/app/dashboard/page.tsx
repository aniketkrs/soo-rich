"use client";
import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Package, RefreshCw } from "lucide-react";
import { FounderShell } from "@/components/founder/FounderShell";
import { FollowUpPanel } from "@/components/founder/FollowUpPanel";
import { useDesk, api } from "@/components/founder/useDesk";
import { STAGE_LABEL, stageOf, ago, KIND_WORDS, type LeadRow } from "@/lib/ui/stage";
import { PRODUCTS, type ProductId } from "@/lib/domain/catalog";
import { quoteOf } from "@/lib/ui/ritual";

export default function OverviewPage() {
  const router = useRouter();
  const [realOnly, setRealOnly] = useState(true);
  const { leads, replies, metrics: m, deliveries, error, loadedAt, reload, joined } = useDesk(realOnly);

  const sum = useMemo(() => {
    const rows = leads ?? [];
    const day = Date.now() - 86400000;
    const leadIds = new Set(rows.map((l) => l.id));
    const openReplies = replies.filter((r) => leadIds.has(r.leadId) && r.draftStatus === "pending" && (r.isComplaint || r.isDeliveryDelay || r.isSimpleQuestion));
    return {
      fresh: rows.filter((l) => new Date(l.createdAt).getTime() > day && stageOf(l) !== "blocked").length,
      waiting: rows.filter((l) => l.pendingMessage).length,
      replies: openReplies.length,
      paused: rows.filter((l) => stageOf(l) === "paused").length,
      out: rows.filter((l) => l.unsubscribedAt).length,
      buyers: rows.filter((l) => l.becameBuyer).length,
      openReplies,
    };
  }, [leads, replies]);

  const attention = useMemo(() => {
    const rows = (leads ?? []).filter((l) => ["waiting", "review"].includes(stageOf(l)));
    rows.sort((a, b) => Number(b.needsHumanReview && !b.resolvedAt) - Number(a.needsHumanReview && !a.resolvedAt) || +new Date(b.createdAt) - +new Date(a.createdAt));
    return rows.slice(0, 8);
  }, [leads]);

  const funnel = m?.funnel;
  const steps: [string, number | undefined, string][] = [
    ["Sign-ups received", funnel?.received, "/people"],
    ["Qualified", funnel?.qualified, "/people?group=qualified"],
    ["Needs a look", funnel?.review, "/people?group=review"],
    ["Paused", funnel?.paused, "/people?group=paused"],
    ["Blocked", funnel?.blocked, "/people?group=blocked"],
    ["Opted out", funnel?.optedOut, "/people?group=opted_out"],
    ["Our own tests", funnel?.test, "/people?group=test"],
  ];

  const cards: [string, number, string, string, string][] = [
    ["New people", sum.fresh, "joined in the last 24 hours", "mint", "/people?stage=new"],
    ["Waiting approval", sum.waiting, "drafts ready, not sent yet", "gold", "/approvals"],
    ["Replies need you", sum.replies, "problems and questions", "rose", "/replies"],
    ["Paused", sum.paused, "no messages going out", "lilac", "/people?stage=paused"],
    ["Opted out", sum.out, "stopped for good", "", "/people?stage=opted_out"],
    ["Buyers", sum.buyers, "marked by you", "mint", "/people?stage=buyer"],
  ];

  return (
    <FounderShell>
      <header className="f-head">
        <div>
          <div className="f-eyebrow">Good evening, Kanav</div>
          <h1>What needs you today</h1>
          <p>The system reads each sign-up and prepares the next step. Requested result emails go out automatically; custom messages still need your approval.</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button className="f-filter" aria-pressed={!realOnly} onClick={() => setRealOnly(false)}>Everyone (includes sample people)</button>
          <button className="f-filter" aria-pressed={realOnly} onClick={() => setRealOnly(true)}>Only real sign-ups</button>
          <button className="f-btn ghost sm" onClick={reload} aria-label="Refresh"><RefreshCw size={14} aria-hidden="true" /></button>
          {loadedAt && <span className="f-small">Updated {new Date(loadedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>}
        </div>
      </header>

      {error && <div className="f-why" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

      <section className="f-cards" aria-label="Today at a glance">
        {cards.map(([label, n, hint, tone, href]) => (
          <Link key={label} href={href} className={"f-stat " + tone}>
            <span>{label}</span>
            {leads ? <b>{n}</b> : <div className="f-skel" style={{ height: 40, width: 60 }} />}
            <i>{hint}</i>
          </Link>
        ))}
      </section>

      <div className="f-split" style={{ marginTop: 18 }}>
        <section className="f-panel" aria-labelledby="attn">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <h2 id="attn">Needs my attention</h2>
            <Link href="/approvals" className="f-btn ghost sm">Open approval queue <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
          {!leads ? (
            <div className="f-grid" style={{ marginTop: 12 }}>{[0, 1, 2].map((i) => <div key={i} className="f-skel" style={{ height: 58 }} />)}</div>
          ) : attention.length === 0 && sum.openReplies.length === 0 ? (
            <div className="f-empty"><b>All clear.</b>Nothing is waiting for you right now.</div>
          ) : (
            <div>
              {sum.openReplies.slice(0, 3).map((r) => {
                const l = (leads ?? []).find((x) => x.id === r.leadId);
                return (
                  <button key={r.id} className="f-attn" style={{ width: "100%", textAlign: "left" }} onClick={() => l && router.push(`/people/${l.publicToken}`)}>
                    <span className="f-tag rose">{r.isDeliveryDelay ? "Delivery problem" : r.isComplaint ? "Problem reply" : "Question"}</span>
                    <span style={{ flex: 1 }}><b>{r.leadName}</b> <span className="f-own">“{quoteOf(r.text, 90)}”</span></span>
                    <span className="f-small">{ago(r.createdAt)}</span>
                  </button>
                );
              })}
              {attention.map((l) => <AttentionRow key={l.id} l={l} onOpen={() => router.push(`/people/${l.publicToken}`)} />)}
            </div>
          )}
        </section>

        <div className="f-grid">
          <section className="f-panel" aria-labelledby="quality">
            <h3 id="quality">Real sign-ups, step by step</h3>
            <dl className="f-kv" style={{ gridTemplateColumns: "1fr auto" }}>
              {steps.map(([label, n, href]) => <Fragment key={label}><dt><Link href={href}>{label}</Link></dt><dd><b>{n ?? "–"}</b></dd></Fragment>)}
            </dl>
            <p className="f-small" style={{ margin: "10px 0 18px" }}>Every sign-up is counted once, so the lines below the first add up to it. {funnel?.repeats ?? 0} repeat {funnel?.repeats === 1 ? "entry was" : "entries were"} merged. {funnel?.sample ?? 0} sample people are left out.</p>
            <h3>Quality</h3>
            <dl className="f-kv" style={{ gridTemplateColumns: "1fr auto" }}>
              <dt>Clear buying intent, real people</dt><dd><b>{m?.highIntentPct == null ? "–" : m.highIntentPct + "%"}</b></dd>
              <dt>Sleep checks finished</dt><dd><b>{m?.localStats.completions ?? "–"}</b></dd>
              <dt>AI agreement on sample test cases</dt><dd><b>{m ? m.aiVsFounderAgreementPct + "%" : "–"}</b></dd>
              <dt>AI cost per sign-up</dt><dd><b>${(m?.costPerLeadUsd ?? 0).toFixed(3)}</b></dd>
            </dl>
            <p className="f-small" style={{ marginTop: 12 }}>AI: {m?.aiProvider ?? "rules"}. Email: {!m ? "–" : m.liveEmailConfigured ? "real sending is on for permitted addresses" : "previews only"}.</p>
          </section>
          <FollowUpPanel deliveries={deliveries} loading={!leads} />
          <section className="f-panel" aria-labelledby="stock">
            <h3 id="stock"><Package size={13} style={{ display: "inline", marginRight: 6 }} aria-hidden="true" />Stock guard · demo</h3>
            <p className="f-small" style={{ marginBottom: 10 }}>Out of stock means no reorder nudge. People get a back-in-stock note instead.</p>
            <div className="f-filters">
              {(Object.keys(PRODUCTS) as ProductId[]).map((sku) => {
                const ok = m?.stockState?.[sku] ?? true;
                return (
                  <button key={sku} className={"f-tag " + (ok ? "mint" : "rose")} style={{ cursor: "pointer" }} onClick={async () => { await api("/api/config/stock", "POST", { productId: sku, inStock: !ok }); reload(); }}>
                    {PRODUCTS[sku].name}: {ok ? "in stock" : "out of stock"}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
      {joined && <div className="f-toast" role="status">{joined}</div>}
    </FounderShell>
  );
}

function AttentionRow({ l, onOpen }: { l: LeadRow; onOpen: () => void }) {
  const st = stageOf(l);
  const [label, tone] = STAGE_LABEL[st];
  return (
    <button className="f-attn" style={{ width: "100%", textAlign: "left" }} onClick={onOpen}>
      <span className="f-score">{l.sleepScore}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b>{l.name}</b>{(l.isSeed || l.isTest) && <span className="f-small"> · {l.isSeed ? "sample" : "test"}</span>}
        <span className="f-own" style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.openAnswer ? `“${quoteOf(l.openAnswer, 110)}”` : "No words shared"}</span>
      </span>
      <span className={"f-tag " + tone}>{st === "waiting" && l.pendingMessage ? `${KIND_WORDS[l.pendingMessage.kind] ?? "Draft"} waiting` : label}</span>
      <ArrowRight size={16} className="f-muted" aria-hidden="true" />
    </button>
  );
}
