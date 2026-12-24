"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Circle, CircleCheck, Moon } from "lucide-react";
import { UI_QUESTIONS, toBackendAnswers } from "@/lib/ui/questions";
import { personalLine, quoteOf, ritualFor } from "@/lib/ui/ritual";
import { scoreQuiz } from "@/lib/domain/rules";
import { Brand, Credit, Ripples, ScoreMoon, TopBar, UserScreen } from "./UserBits";
import { ResultCardView, SharePreview } from "./ResultCard";
import { savePhoneCopy } from "@/lib/ui/phone-copy";
import { rememberSavedScore } from "@/lib/ui/score-handoff";

type View = "home" | "q" | "words" | "contact" | "saving" | "error" | "private" | "share";
const TOTAL = 7;

export function SleepCheck() {
  const router = useRouter();
  const params = useSearchParams();
  const ref = params.get("ref") ?? "";
  const [view, setView] = useState<View>("home");
  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [words, setWords] = useState("");
  const [bedtime, setBedtime] = useState("23:00");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [aiOk, setAiOk] = useState(false);
  const [gatewayOn, setGatewayOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savePhase, setSavePhase] = useState<"pending" | "saved">("pending");
  const [confirmedScore, setConfirmedScore] = useState<number | null>(null);
  const [saveUncertain, setSaveUncertain] = useState(false);
  const submitting = useRef(false);
  const [challenge, setChallenge] = useState<{ id: string; q: string } | null>(null);
  const [solution, setSolution] = useState("");
  const loadedAt = useRef<number|null>(null);
  const demoInvite = useRef<string|undefined>(undefined);
  // A finished quiz is counted once: with the signup, or on its own when nothing is saved.
  const completion = useRef<"none" | "due" | "counted">("none");
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadedAt.current=performance.now();
    const hash=new URLSearchParams(window.location.hash.slice(1));
    const token=hash.get("demo");
    if(token){
      if(/^[a-f0-9]{64}$/.test(token))demoInvite.current=token;
      // Secret is fragment-only, never sent in navigation/referrers or appended to result links.
      window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
    }
  }, []);
  useEffect(() => {
    // Offer the AI permission box only when the AI helper is actually switched on.
    fetch("/api/connections", { cache: "no-store" })
      .then((r) => r.json())
      .then((v: { plan?: Record<string, string> }) => setGatewayOn(Object.values(v.plan ?? {}).includes("gateway")))
      .catch(() => setGatewayOn(false));
  }, []);
  useEffect(() => {
    window.addEventListener("pagehide", countWithoutSignup);
    return () => window.removeEventListener("pagehide", countWithoutSignup);
  }, []);
  useEffect(() => { window.scrollTo({ top: 0 }); top.current?.focus(); }, [view, qi]);

  const answers = useMemo(() => toBackendAnswers(picked), [picked]);
  const score = useMemo(() => scoreQuiz(answers).sleepScore, [answers]);
  const ritual = useMemo(() => ritualFor(words, answers), [words, answers]);
  const q = UI_QUESTIONS[qi];
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const willSave = emailValid && consent;

  function countWithoutSignup() {
    if (completion.current !== "due") return;
    completion.current = "counted";
    navigator.sendBeacon("/api/completion");
  }

  function back() {
    if (view === "q") { if (qi === 0) setView("home"); else setQi(qi - 1); }
    else if (view === "words") { setView("q"); setQi(UI_QUESTIONS.length - 1); }
    else if (view === "contact") setView("words");
  }

  async function submit() {
    if (submitting.current) return;
    setError(null);
    if (!willSave) { countWithoutSignup(); setView("private"); return; }
    const quizFinished = completion.current === "due";
    completion.current = "counted";
    submitting.current = true;
    setSavePhase("pending");
    setConfirmedScore(null);
    setView("saving");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || email.trim().split("@")[0],
          email: email.trim(),
          bedtime,
          emailConsent: true,
          whatsappOptIn: false,
          openAnswer: words.trim(),
          quizAnswers: answers,
          cloudConsent: gatewayOn && aiOk ? ["gateway"] : [],
          referredByCode: ref || null,
          website: "", // no editable/autofillable trap; API still rejects a nonempty value
          formElapsedMs: loadedAt.current===null?undefined:Math.min(86_400_000,Math.max(0,performance.now()-loadedAt.current)),
          demoInvite: demoInvite.current,
          quizFinished,
          challenge: challenge?.id,
          solution,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        // A network/5xx failure can occur after a durable write. Do not
        // claim the profile/email was absent or automatically retry.
        setSaveUncertain(res.status >= 500);
        if (quizFinished && res.status < 500) completion.current = "due"; // nothing was saved
        if (json.challenge) setChallenge({ id: json.challenge, q: json.error });
        setError(json.error || "We couldn’t save your card just now.");
        setView(json.challenge ? "contact" : "error");
        return;
      }
      if (typeof json.publicToken !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(json.publicToken)) throw new Error("Result response was incomplete.");
      // 201 arrives only after the server finishes the original durable
      // write. Show its exact score during navigation; never persist a new
      // copy of the result or token in local/session storage.
      rememberSavedScore(json.publicToken, json.me?.sleepScore);
      if (typeof json.me?.sleepScore === "number" && Number.isInteger(json.me.sleepScore) && json.me.sleepScore >= 0 && json.me.sleepScore <= 100) setConfirmedScore(json.me.sleepScore);
      if (json.me?.temporary) savePhoneCopy(json.publicToken, json.me);
      setSavePhase("saved");
      setSaveUncertain(false);
      router.push(`/result/${json.publicToken}?welcome=1`);
    } catch {
      setSaveUncertain(true);
      setError(null);
      setView("error");
    } finally {
      submitting.current = false;
    }
  }

  if (view === "home")
    return (
      <UserScreen sky="tall" label="Soo Rich sleep check">
        <div className="u-top"><Brand /></div>
        <div className="u-home-space" aria-hidden="true" />
        <h1 className="u-h1 u-in">A quieter mind.<br />A gentler night.</h1>
        <p className="u-sub u-center u-in" style={{ fontSize: 18 }}>A short sleep check to find one small<br />thing to try before bed.</p>
        <div className="u-grow" style={{ minHeight: 40 }} />
        {ref && <p className="u-note u-center" style={{ marginBottom: 12 }}>A friend shared this with you.</p>}
        <button className="u-btn gold" onClick={() => { setView("q"); setQi(0); }}>Start Sleep Check</button>
        <p className="u-note u-center" style={{ marginTop: 20 }}>One minute  ·  Your answers stay private</p>
        <Credit />
      </UserScreen>
    );

  if (view === "q" && q) {
    const sel = picked[q.id];
    return (
      <UserScreen label={q.title}>
        <TopBar onBack={back} step={qi + 1} total={TOTAL} />
        <div ref={top} tabIndex={-1} className="u-q u-in" key={q.id} style={{ outline: "none" }}>
          <h1 className="u-h2" id={"q-" + q.id}>{q.title}</h1>
          <p className="u-sub">Think about the past week.</p>
          <div className="u-opts" role="radiogroup" aria-labelledby={"q-" + q.id}>
            {q.options.map((o, i) => (
              <button key={o.label} type="button" role="radio" aria-checked={sel === i} aria-pressed={sel === i} className="u-opt" onClick={() => setPicked({ ...picked, [q.id]: i })}>
                {o.label}
                {sel === i ? <CircleCheck size={22} aria-hidden="true" /> : <Circle size={22} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>
        <div className="u-grow" />
        <div className="u-question-ripple"><Ripples /></div>
        <button className="u-btn gold" disabled={sel === undefined} onClick={() => { if (qi < UI_QUESTIONS.length - 1) setQi(qi + 1); else { if (completion.current === "none") completion.current = "due"; setView("words"); } }}>Continue</button>
      </UserScreen>
    );
  }

  if (view === "words")
    return (
      <UserScreen label="What bothers you most at night?">
        <TopBar onBack={back} step={6} total={TOTAL} />
        <div ref={top} tabIndex={-1} className="u-q u-in" style={{ outline: "none" }}>
          <h1 className="u-h2" id="words-label">What bothers you most at night?</h1>
          <p className="u-sub">A few words are enough. English, Hindi or Hinglish is fine.</p>
          <textarea className="u-area" style={{ marginTop: 32 }} aria-labelledby="words-label" maxLength={1200} value={words} onChange={(e) => setWords(e.target.value)} placeholder="For example, I keep thinking about tomorrow’s work…" />
          <p className="u-note" style={{ marginTop: 14 }}>Private. Only the Soo Rich team can see what you share here.</p>
        </div>
        <div className="u-grow" />
        <button className="u-btn gold" style={{ marginTop: 30 }} disabled={!words.trim()} onClick={() => setView("contact")}>Continue</button>
        <button className="u-link" style={{ marginTop: 8 }} onClick={() => { setWords(""); setView("contact"); }}>Skip this question</button>
      </UserScreen>
    );

  if (view === "contact")
    return (
      <UserScreen label="Bedtime and permission">
        <TopBar onBack={back} step={7} total={TOTAL} />
        <form ref={top as unknown as React.RefObject<HTMLFormElement>} tabIndex={-1} style={{ outline: "none" }} className="u-in" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <h1 className="u-h2" style={{ marginTop: 18 }}>When do you usually go to bed?</h1>
          <div className="u-field" style={{ marginTop: 22 }}>
            <label htmlFor="bed" className="sr-only">Usual bedtime</label>
            <input id="bed" type="time" required value={bedtime} onChange={(e) => setBedtime(e.target.value || "23:00")} />
            <Moon size={22} color="#FFDA94" aria-hidden="true" />
          </div>
          <h2 className="u-h3" style={{ marginTop: 40 }}>Save your result by email?</h2>
          <p className="u-sub" style={{ marginTop: 8, fontSize: 16 }}>Both fields are optional.</p>
          <div className="u-stack" style={{ marginTop: 20, gap: 12 }}>
            <div className="u-field"><label htmlFor="fn">First name</label><input id="fn" autoComplete="given-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Mira" /></div>
            <div className="u-field"><label htmlFor="em">Email</label><input id="em" type="email" inputMode="email" autoComplete="email" maxLength={160} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="mira@example.com" /></div>
            <label className="u-check">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>Yes, email me my result tonight, then a few short notes about my ritual and the launch. I can stop anytime.</span>
            </label>
            {gatewayOn && (
              <label className="u-check">
                <input type="checkbox" checked={aiOk} onChange={(e) => setAiOk(e.target.checked)} />
                <span>Optional: let Soo Rich’s AI helper (Vercel AI Gateway) read my words to shape my messages. Without this, simple rules read them.</span>
              </label>
            )}
            {challenge && (
              <div className="u-field"><label htmlFor="ch">Quick check</label><input id="ch" inputMode="numeric" value={solution} onChange={(e) => setSolution(e.target.value)} placeholder={challenge.q.replace(/^.*What is /, "").replace("?", " = ?")} /></div>
            )}
            {email && !emailValid && <p className="u-note" role="status">Please check the email address.</p>}
            {email && emailValid && !consent && <p className="u-note" role="status">Tick the box to save your result. Or see it now without saving.</p>}
            {error && <p className="u-err" role="alert">{error}</p>}
          </div>
          <div style={{ height: 28 }} />
          <button className="u-btn gold" type="submit">See my result</button>
          <button className="u-link" type="button" style={{ marginTop: 8 }} onClick={() => setView("private")}>Continue without email</button>
        </form>
      </UserScreen>
    );

  if (view === "saving")
    return (
      <UserScreen label="Your sleep score">
        <div className="u-top"><Brand /></div>
        <div className="u-state" role="status" aria-live="polite">
          <h1 className="u-h2">Your sleep score</h1>
          <ScoreMoon score={confirmedScore ?? score} />
          <p className="u-sub">{savePhase === "saved" ? "Your result is saved. Opening your sleep card…" : "Your score is ready. We’re saving your result and preparing the email you requested."}</p>
          <p className="u-note">Keep this page open for a moment.</p>
        </div>
      </UserScreen>
    );

  if (view === "error")
    return (
      <UserScreen label="Could not save">
        <div className="u-top"><Brand /></div>
        <div className="u-state" role="alert">
          <h1 className="u-h2">Your sleep score</h1>
          <ScoreMoon score={score} />
          <p className="u-sub">{saveUncertain ? "We couldn’t confirm your save. Your result may already be saved; check your inbox before trying again." : (error || "Your answers are still here. We couldn’t save your card just now.")}</p>
        </div>
        <button className="u-btn gold" onClick={submit}>Try again</button>
        <button className="u-link" style={{ marginTop: 8 }} onClick={() => setView("private")}>{saveUncertain ? "View my local result" : "See my result without saving"}</button>
      </UserScreen>
    );

  if (view === "share") return <SharePreview ritual={ritual} link={typeof window !== "undefined" ? window.location.origin + "/" : "/"} onCancel={() => setView("private")} />;

  // Private result: computed on this phone, nothing saved, nothing sent.
  const line = personalLine(name, ritual);
  return (
    <ResultCardView
      score={score}
      line={line}
      quote={quoteOf(words)}
      ritual={ritual}
      saved={saveUncertain ? "unconfirmed" : "private"}
      onShare={() => setView("share")}
      onContinue={() => { setView("home"); setPicked({}); setQi(0); setWords(""); setSaveUncertain(false); }}
      continueLabel="Done"
    />
  );
}
