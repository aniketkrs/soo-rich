"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CircleCheck, Moon, PhoneCall } from "lucide-react";
import { personalLine, quoteOf, reminderTime, ritualFor } from "@/lib/ui/ritual";
import { Brand, Credit, QuietMoon, Ripples, ScoreMoon, UserScreen } from "./UserBits";
import { ResultCardView, SharePreview } from "./ResultCard";
import { takeSavedScore } from "@/lib/ui/score-handoff";

type Delivery = "accepted" | "sending" | "failed" | "unconfirmed";
/** Heading, tag and footnote for the scorecard email. Only the provider's acceptance counts as sent. */
const EMAIL_WORDS: Record<Delivery, [string, string, string]> = {
  accepted: ["Your scorecard email was accepted for sending; check your inbox.", "Email accepted", "The email provider accepted the request. Inbox delivery may take a moment."],
  sending: ["We’re sending your scorecard email now.", "Sending", "This page updates when the email provider answers."],
  failed: ["We couldn’t send your scorecard email, so here it is instead.", "Not sent", "Your result is safe. Keep this page’s link to come back to it."],
  unconfirmed: ["Email delivery isn’t confirmed yet. You can see your message preview below.", "Preview · unconfirmed", "This preview does not confirm that an actual email was delivered."],
};

type Me = {
  firstName: string; sleepScore: number; concern: string; quizAnswers: Record<string, string>; bedtime: string; reminderAt: string;
  referralCode: string; emailUpdates: boolean; emailConfirmed: boolean; paused: boolean; optedOut: boolean; care: boolean;
  helplines: { name: string; number: string }[]; stage: string; night2Ready: boolean;
  welcome: { subject: string | null; body: string; delivery?: Delivery } | null; night2: { subject: string | null; body: string } | null;
  lastReply: { text: string; at: string } | null;
  temporary?: boolean;
};

const PHONE_COPY_NOTE = "This demo link keeps sign-ups for a short time only, so you’re seeing the copy of your card saved on this phone.";
import { dropPhoneCopy, readPhoneCopy, savePhoneCopy } from "@/lib/ui/phone-copy";
type View = "card" | "saved" | "journey" | "checkin" | "thanks" | "share" | "delete";

const QUICK = ["I tried it", "I slept a little better", "It took too long", "I forgot", "I have a question"];

export function ResultJourney({ token }: { token: string }) {
  const params = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [scoreHandoff, setScoreHandoff] = useState<{ token: string; score: number } | null>(null);
  const savedScore = scoreHandoff?.token === token ? scoreHandoff.score : null;
  const [state, setState] = useState<"loading" | "ok" | "missing" | "error">("loading");
  const [view, setView] = useState<View>("card");
  const [quick, setQuick] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [phoneCopy, setPhoneCopy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/me/${encodeURIComponent(token)}`, { cache: "no-store" });
      if (r.status === 404) {
        const copy = readPhoneCopy<Me>(token);
        if (copy) { setMe(copy); setPhoneCopy(true); setState("ok"); return; }
        setScoreHandoff(null); setState("missing"); return;
      }
      if (!r.ok) throw new Error();
      const fresh = (await r.json()) as Me;
      if (fresh.temporary) savePhoneCopy(token, fresh); else dropPhoneCopy(token);
      setMe(fresh);
      setScoreHandoff(null);
      setPhoneCopy(false);
      setState("ok");
    } catch { setScoreHandoff(null); setState("error"); }
  }, [token]);
  useEffect(() => {
    const score = takeSavedScore(token);
    // StrictMode can replay effects; do not erase a still-current one-shot
    // handoff on its second mount, and never display another token's score.
    setScoreHandoff(prev => score === null ? (prev?.token === token ? prev : null) : { token, score });
    load();
  }, [load, token]);
  // The answer arrives before the email is out. Check quietly; a missed check never replaces the card with an error.
  const emailSending = me?.welcome?.delivery === "sending" && !phoneCopy;
  useEffect(() => {
    if (!emailSending) return;
    const timer = setInterval(async () => {
      const fresh = await fetch(`/api/me/${encodeURIComponent(token)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (fresh) setMe(fresh as Me);
    }, 4000);
    return () => clearInterval(timer);
  }, [emailSending, token]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view]);
  useEffect(() => { if (params.get("view") === "checkin") setView("checkin"); }, [params]);

  const ritual = useMemo(() => ritualFor(me?.concern ?? "", me?.quizAnswers), [me]);

  if (state === "loading")
    return (
      <UserScreen label="Loading">
        <div className="u-top"><Brand /></div>
        <div className="u-state" role="status">{savedScore === null ? <><QuietMoon pulse /><h1 className="u-h1">One quiet moment…</h1><p className="u-sub">We’re getting your sleep card ready.</p></> : <><h1 className="u-h2">Your sleep score</h1><ScoreMoon score={savedScore} /><p className="u-sub">Your result is saved. Opening your sleep card…</p></>}</div>
      </UserScreen>
    );
  if (state === "missing")
    return (
      <UserScreen label="Link not working">
        <div className="u-top"><Brand /></div>
        <div className="u-state"><QuietMoon /><h1 className="u-h1">This link isn’t working.</h1><p className="u-sub">Open the link in your latest email again, or start a fresh sleep check.</p></div>
        <Link href="/" className="u-btn gold">Start fresh</Link>
      </UserScreen>
    );
  if (state === "error" || !me)
    return (
      <UserScreen label="Try again">
        <div className="u-top"><Brand /></div>
        <div className="u-state" role="alert"><QuietMoon /><h1 className="u-h1">Let’s try again.</h1><p className="u-sub">We couldn’t open your card just now.</p></div>
        <button className="u-btn gold" onClick={() => { setState("loading"); load(); }}>Try again</button>
      </UserScreen>
    );

  if (me.optedOut)
    return (
      <UserScreen label="Opted out">
        <div className="u-top"><Brand /></div>
        <div className="u-state"><QuietMoon /><h1 className="u-h1">You’ve opted out.</h1><p className="u-sub">You won’t receive any more messages from this journey. Wishing you a restful night.</p></div>
        <Link href="/" className="u-link">Start fresh someday</Link>
      </UserScreen>
    );

  if (me.care)
    return (
      <UserScreen label="We are here">
        <div className="u-top"><Brand /></div>
        <div className="u-state">
          <QuietMoon />
          <h1 className="u-h1">Thank you for telling us.</h1>
          <p className="u-sub">We’ve stopped all messages. If tonight feels heavy, please talk to someone now. You don’t have to carry it alone.</p>
          <div className="u-care" style={{ width: "100%" }}>
            {me.helplines.map((h) => (
              <p key={h.number} className="u-note" style={{ color: "var(--u-cream)" }}>
                <PhoneCall size={16} style={{ display: "inline", marginRight: 8 }} aria-hidden="true" />
                {h.name}: <a href={`tel:${h.number}`}>{h.number}</a>
              </p>
            ))}
          </div>
          <p className="u-note">Take all the time you need.</p>
        </div>
      </UserScreen>
    );

  if (me.paused && view !== "card" && view !== "share")
    return (
      <UserScreen label="Messages paused">
        <div className="u-top"><Brand /></div>
        <div className="u-state"><QuietMoon /><h1 className="u-h1">We understand.</h1><p className="u-sub">We’ve paused your messages. You won’t get another reminder unless you ask us to start again.</p><p className="u-note">Take all the time you need.</p></div>
        <button className="u-btn soft" onClick={() => setView("card")}>See my card</button>
      </UserScreen>
    );

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  if (view === "share") return <SharePreview ritual={ritual} link={`${origin}/?ref=${me.referralCode}`} onCancel={() => setView("card")} />;

  if (view === "card")
    return (
      <ResultCardView
        score={me.sleepScore}
        line={personalLine(me.firstName, ritual)}
        quote={quoteOf(me.concern)}
        ritual={ritual}
        saved={!me.emailUpdates ? "private" : me.emailConfirmed ? "email" : "unconfirmed-email"}
        onShare={() => setView("share")}
        onContinue={() => setView(params.get("welcome") && !me.night2Ready ? "saved" : "journey")}
        note={phoneCopy ? <p className="u-note" style={{ marginTop: 14 }}>{PHONE_COPY_NOTE}</p> : undefined}
      />
    );

  const [emailLine, emailTag, emailFootnote] = EMAIL_WORDS[me.welcome?.delivery ?? "unconfirmed"];
  if (view === "saved")
    return (
      <UserScreen label="You are in">
        <div className="u-top"><Brand /></div>
        <h1 className="u-h1 u-in" style={{ marginTop: 40 }}>You’re in, {me.firstName}.</h1>
        <p className="u-sub u-center u-in">Your result is saved. {emailLine}</p>
        <article className="u-mail u-in" style={{ marginTop: 34 }} aria-label="Welcome email preview">
          <div className="from"><span>Soo Rich   ·   Email preview</span><span className="u-demo" style={{ color: "#5b4fa0", background: "#5b4fa012", borderColor: "#5b4fa033" }}>{emailTag}</span></div>
          {me.welcome?.subject && <h2 className="subj">{me.welcome.subject}</h2>}
          <p style={{ marginTop: me.welcome?.subject ? 0 : 12 }}>{me.welcome?.body ?? `Hi ${me.firstName}, your card is saved. Try “${ritual.title.toLowerCase()}” tonight. We’ll check in tomorrow.`}</p>
          {me.emailUpdates && !me.emailConfirmed && (
            <Link prefetch={false} href={`/confirm/${token}`} className="u-btn gold" style={{ marginTop: 18, minHeight: 46, fontSize: 15 }}>Confirm email updates</Link>
          )}
        </article>
        <p className="u-note u-center" style={{ marginTop: 14 }}>{emailFootnote}</p>
        <div className="u-grow" />
        <button className="u-btn gold" style={{ marginTop: 24 }} onClick={() => setView("journey")}>See my journey</button>
      </UserScreen>
    );

  if (view === "checkin")
    return (
      <UserScreen label="Night 2 check-in">
        <div className="u-top"><Brand /></div>
        <h1 className="u-h2 u-in" style={{ marginTop: 26 }}>How did last night feel?</h1>
        {me.night2 && (
          <details className="u-note" style={{ marginTop: 12 }}>
            <summary style={{ cursor: "pointer" }}>Read tonight’s note (demo preview)</summary>
            <p style={{ marginTop: 8, color: "var(--u-dim)", whiteSpace: "pre-line" }}>{me.night2.body}</p>
          </details>
        )}
        <div className="u-chips u-in" role="radiogroup" aria-label="Quick answer" style={{ marginTop: 26 }}>
          {QUICK.map((q) => <button key={q} type="button" role="radio" aria-checked={quick === q} aria-pressed={quick === q} className="u-chip" onClick={() => setQuick(quick === q ? null : q)}>{q}</button>)}
        </div>
        <label htmlFor="own" className="u-note" style={{ display: "block", marginTop: 30, color: "var(--u-gold)" }}>In your own words  ·  Optional</label>
        <textarea id="own" className="u-area" style={{ marginTop: 12, minHeight: 150 }} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tell us how it went…" />
        {err && <p className="u-err" role="alert" style={{ marginTop: 12 }}>{err}</p>}
        <div className="u-grow" />
        <button className="u-btn gold" style={{ marginTop: 24 }} disabled={sending || (!quick && !note.trim())} onClick={async () => {
          setSending(true); setErr(null);
          const text = [quick, note.trim()].filter(Boolean).join(". ");
          try {
            const r = await fetch(`/api/me/${encodeURIComponent(token)}/reply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
            if (r.status === 404 && phoneCopy) { setErr("This demo link was reset, so your reply couldn’t be saved. Your card is still on this phone."); return; }
            if (!r.ok) throw new Error();
            await load();
            setView("thanks");
          } catch { setErr("We couldn’t send that just now. Your words are still here."); }
          finally { setSending(false); }
        }}>{sending ? "Sending…" : "Send my reply"}</button>
        <Link prefetch={false} href={`/unsubscribe/${token}`} className="u-link" style={{ marginTop: 8 }}>Stop messages</Link>
      </UserScreen>
    );

  if (view === "thanks")
    return (
      <UserScreen label="Reply received">
        <div className="u-top"><Brand /></div>
        <div className="u-state"><QuietMoon /><h1 className="u-h1">Thank you, {me.firstName}.</h1><p className="u-sub">We’ve received your reply. That’s all for tonight.</p></div>
        <button className="u-btn soft" onClick={() => setView("card")}>See my card</button>
      </UserScreen>
    );

  if (view === "delete")
    return (
      <UserScreen label="Delete my data">
        <div className="u-top"><Brand /></div>
        <div className="u-state"><h1 className="u-h1">Delete everything?</h1><p className="u-sub">Your answers, card and messages will be removed from Soo Rich. This can’t be undone.</p></div>
        <button className="u-btn soft" onClick={async () => { await fetch(`/api/me/${encodeURIComponent(token)}`, { method: "DELETE" }).catch(() => {}); dropPhoneCopy(token); setState("missing"); }}>Yes, delete my data</button>
        <button className="u-link" style={{ marginTop: 8 }} onClick={() => setView("journey")}>Keep it</button>
      </UserScreen>
    );

  // My journey
  const replied = !!me.lastReply && me.night2Ready;
  return (
    <UserScreen label="My journey">
      <div className="u-top"><Brand /></div>
      <h1 className="u-h2 u-in" style={{ marginTop: 26 }}>My journey</h1>
      <div style={{ margin: "18px -24px 6px" }}><Ripples height={65} /></div>
      <div className="u-stack u-in" style={{ gap: 20 }}>
        <section className="u-card">
          <h2 className="u-h3" style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 22 }}><CircleCheck size={25} color="#9DE3CD" aria-hidden="true" /> Night 1   ·   Done</h2>
          <p className="dim" style={{ marginTop: 18 }}>You finished your sleep check. Your card is ready whenever you need it.</p>
        </section>
        <section className="u-card">
          <h2 className="u-h3" style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 22 }}>
            {replied ? <CircleCheck size={25} color="#9DE3CD" aria-hidden="true" /> : <Moon size={25} color="#FFDA94" aria-hidden="true" />}
            Night 2   ·   {replied ? "Done" : me.night2Ready ? "Tonight" : "Coming up"}
          </h2>
          <p className="dim" style={{ marginTop: 18 }}>
            {replied ? "Thanks for your reply. We read every one." : me.night2Ready
              ? `How did it feel to try “${ritual.title.toLowerCase()}”? One tap is enough.`
              : me.emailUpdates
                ? `After your first box arrives: one short email at ${reminderTime(me.bedtime)}, 45 minutes before bed. Never after.`
                : `Tonight, try “${ritual.title.toLowerCase()}”. Your card is here whenever you need it.`}
          </p>
          {me.night2Ready && !replied && <button className="u-btn gold" style={{ marginTop: 18, minHeight: 48 }} onClick={() => setView("checkin")}>Check in now</button>}
        </section>
      </div>
      <div className="u-grow" />
      <button className="u-btn gold" style={{ marginTop: 30 }} onClick={() => setView("card")}>View my card</button>
      {me.emailUpdates && <Link prefetch={false} href={`/unsubscribe/${token}`} className="u-link" style={{ marginTop: 8 }}>Stop messages</Link>}
      <button className="u-link" style={{ fontSize: 13, color: "#8f8fb5" }} onClick={() => setView("delete")}>Delete my data</button>
      <Credit />
    </UserScreen>
  );
}
