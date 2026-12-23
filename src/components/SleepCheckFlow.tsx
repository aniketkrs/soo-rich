"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, ArrowLeft, Sparkles, ShieldCheck, Check, Clock, MessageSquareHeart } from "lucide-react";
import { ARCHETYPES, QUIZ_QUESTIONS, PRODUCTS } from "@/lib/domain/catalog";
import { scoreQuiz, type QuizAnswers } from "@/lib/domain/rules";
import { ActorBadge } from "./Badge";
import { LiveCountersBar, type LiveMetrics } from "./LiveCountersBar";
import {providers,type Provider,type ConnectionView} from "@/lib/ai/providers";
import {Button} from "./ui/button";

const SAMPLE_NOTES = [
  {
    label: "Hinglish high-intent",
    text: "Raat ko founder calls ke baad dimag band nahi hota. Already tried melatonin gummies, hated the taste. Ready to test chocolate fudge!",
  },
  {
    label: "Hindi (Devanagari)",
    text: "रात को काम के बाद दिमाग बहुत सोचता है। पहले कैमोमाइल चाय ट्राई की है, आपकी चॉकलेट फज टेस्ट करनी है।",
  },
  {
    label: "Gifting for parents",
    text: "Looking to buy a warm evening chocolate box as a gift for my parents in Pune. Happy to pre-order.",
  },
  {
    label: "Nut allergy (safety test)",
    text: "Severe hazelnut allergy! Excited to try a dairy-free evening mint instead.",
  },
];

export function SleepCheckFlow({ initialMetrics }: { initialMetrics?: LiveMetrics | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const refCode = searchParams.get("ref") ?? "";

  const [started,start] = useState(false);
  const [contact,setContact] = useState(false);
  const [external,setExternal]=useState<Provider[]>([]);
  const [allowCloud,setCloud]=useState(false);
  useEffect(()=>{
    if(!contact)return;
    setCloud(false);
    fetch("/api/connections",{cache:"no-store"}).then(r=>r.json()).then((v:ConnectionView)=>setExternal([...new Set(Object.values(v.plan).filter(p=>p!=="ollama"))])).catch(()=>setExternal([]));
  },[contact]);
  const [step, setStep] = useState<number>(0); // 0..4 quiz, 5 = signup form
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [formLoadedAt, setFormLoadedAt] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [bedtime, setBedtime] = useState("23:30");
  const [openAnswer, setOpenAnswer] = useState("");
  const [emailConsent, setEmailConsent] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false); // UNTICKED by default!
  const [challenge,challengeSet]=useState("");const [solution,solve]=useState("");
  const [website, setWebsite] = useState(""); // honeypot

  useEffect(() => {
    setFormLoadedAt(Date.now());
  }, []);

  const quizResult = useMemo(() => scoreQuiz(answers), [answers]);
  const archetype = ARCHETYPES[quizResult.archetype];

  const currentQ = QUIZ_QUESTIONS[step];

  function handleSelectOption(questionId: string, value: string) {
    const next = { ...answers, [questionId]: value };
    setAnswers(next);
    if (step < QUIZ_QUESTIONS.length - 1) {
      setTimeout(() => setStep(step + 1), 160);
    } else {
      setTimeout(() => {
        void fetch("/api/completion",{method:"POST"});
        setStep(QUIZ_QUESTIONS.length);
      }, 200);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone: phone.trim() || null,
          city: city.trim() || null,
          pincode: pincode.trim() || null,
          bedtime,
          emailConsent, cloudConsent:allowCloud?external:[],
          whatsappOptIn,
          openAnswer,
          quizAnswers: answers,
          referredByCode: refCode || null,
          website,challenge,solution,
          formLoadedAt,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if(json.challenge){challengeSet(json.challenge);solve("")}
        setError(json.error || "Could not submit your check. Please review the fields.");
        setSubmitting(false);
        return;
      }
      router.push(`/result/${json.publicToken}`);
    } catch {
      setError("Network glitch — please try again.");
      setSubmitting(false);
    }
  }

  if (!started) return <>
    <section className="hero">
      <div className="scene" aria-hidden="true"/>
      <div className="hero-copy">
        <p className="eyebrow"><span/> Tomorrow starts tonight</p>
        <h1>How rich is<br/><em>your sleep?</em></h1>
        <p className="invite">Take the 60-second sleep check.<br/>Watch what happens next.</p>
        <Button className="gold" onClick={()=>{start(true);window.scrollTo(0,0)}}>Start my sleep check <ArrowRight size={19}/></Button>
        <p className="caption">{refCode ? "A friend saved you a spot. " : ""}Five questions · A personal card to keep</p>
      </div>
    </section>
    <section className="pulse"><div className="pulse-label"><span>Waitlist pulse</span> Local activity · includes simulated data</div><LiveCountersBar /></section>
  </>
  return (<div className="check-wrap">
      <section className="mx-auto max-w-2xl">
        <div className="card-night rounded-3xl p-5 sm:p-8">
          <div className="flex items-center gap-4 mb-5">
            <span className="phase" style={{background:"linear-gradient(90deg,#f3cd87 "+((step+1+Number(contact))*100/7)+"%,#353056 0)"}}/>
            <div className="flex-1"><div className="eyebrow" aria-live="polite">Step {step+1+Number(contact)} of 7</div>
            <progress className="w-full h-1" value={step+1+Number(contact)} max={7}/></div>
            <button className="text-sm text-[#CBC6DE]" onClick={()=>{start(false);setContact(false);setStep(0);setAnswers({})}}>Exit</button>
          </div>
          {step < QUIZ_QUESTIONS.length && currentQ ? (
            <div className="space-y-5 arrive" key={step}>
              <div className="space-y-1.5">
                <h2 className="font-serif text-2xl sm:text-3xl text-[#FFF6E7] leading-snug">
                  {currentQ.title}
                </h2>
                <p className="text-sm text-[#BBB6D4]">{currentQ.subtitle}</p>
              </div>

              <div className="space-y-2.5">
                {currentQ.options.map((opt) => {
                  const selected = answers[currentQ.id as keyof QuizAnswers] === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelectOption(currentQ.id, opt.value)}
                      className={`w-full text-left rounded-2xl border px-4 py-3.5 transition flex items-start justify-between gap-3 cursor-pointer ${
                        selected
                          ? "border-[#F3CD87] bg-[#F3CD87]/14"
                          : "border-[#F4E8D6]/10 bg-[#12102C]/80 hover:border-[#F3CD87]/45 hover:bg-[#26214C]"
                      }`}
                    >
                      <div>
                        <div className="text-[15px] font-medium text-[#FFF6E7]">
                          {opt.label}
                        </div>
                        <div className="text-xs text-[#BBB6D4] mt-0.5">{opt.hint}</div>
                      </div>
                      <span
                        className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          selected
                            ? "border-[#F3CD87] bg-[#F3CD87] text-[#0C0A21]"
                            : "border-[#F4E8D6]/20"
                        }`}
                      >
                        {selected && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => step ? setStep(step-1) : start(false)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#BBB6D4] hover:text-[#FFF6E7] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back
                </button>

              </div>
            </div>
          ) : (
            <form onSubmit={e=>{if(contact)handleSubmit(e);else{e.preventDefault();setContact(true)}}} className="space-y-5">
              {/* Prefilled quiz summary (NEVER ask twice!) */}
              <div className="rounded-2xl border border-[#F3CD87]/30 bg-gradient-to-br from-[#2C2560] to-[#171432] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-[#F3CD87]">
                    <span>{archetype.badgeSymbol} Carried forward from your quiz</span>
                  </div>
                  <div className="font-serif text-2xl text-[#FFF6E7]">
                    {archetype.name}{" "}
                    <span className="font-mono text-sm text-[#9FD1BC] ml-1">
                      · Score {quizResult.sleepScore}/100
                    </span>
                  </div>
                  <p className="text-xs text-[#CBC6DE]">
                    Concern prefilled: <span className="text-[#FFF6E7]">{quizResult.primaryConcern}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={()=>{setContact(false);setStep(0)}}
                  className="text-xs text-[#CBC6DE] hover:text-[#FFF6E7] underline underline-offset-4 shrink-0 self-start sm:self-center cursor-pointer"
                >
                  Retake quiz
                </button>
              </div>

              {!contact ? <div className="space-y-5 arrive">
              {/* Single open-text question in ANY language */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="openAnswer" className="text-sm font-medium text-[#FFF6E7]">
                    What does a bad night look like for you, and what have you tried?
                  </label>
                  <ActorBadge actor="ai" label="Local AI + rules" />
                </div>
                <p className="text-xs text-[#BBB6D4]">
                  English, Hindi (देवनागरी), or Hinglish — write however you speak. We never ask your sleep concern again.
                </p>
                <textarea
                  id="openAnswer" maxLength={4000}
                  rows={3}
                  value={openAnswer}
                  onChange={(e) => setOpenAnswer(e.target.value)}
                  placeholder="e.g. Raat ko calls ke baad dimag band nahi hota. Tried melatonin gummies, didn't like the taste..."
                  className="w-full rounded-2xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-4 py-3 text-sm text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/70 resize-y"
                />
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <span className="text-[11px] text-[#B4AECA] self-center mr-1">Try sample:</span>
                  {SAMPLE_NOTES.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => setOpenAnswer(s.text)}
                      className="rounded-full border border-[#F4E8D6]/12 bg-[#FFF6E7]/5 px-2.5 py-1 text-[11px] text-[#D2CDE4] hover:border-[#F3CD87]/45 hover:text-[#FFF6E7] transition cursor-pointer"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

                <div className="flex items-center justify-between">
                  <button type="button" onClick={()=>setStep(step-1)}>Back</button>
                  <Button className="gold" onClick={()=>{setContact(true);window.scrollTo(0,0)}}>Save my score <ArrowRight size={18}/></Button>
                </div></div> : <div className="space-y-5 arrive">
                <button type="button" onClick={()=>setContact(false)}>← Edit my note</button>
                <p className="text-sm text-[#CBC6DE]">Join the local waitlist. Notes stay on this Mac unless you opt in to cloud processing. Tester invitations are separate.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="name" className="block text-xs text-[#CBC6DE] mb-1">
                    Name *
                  </label>
                  <input
                    id="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Kanav"
                    className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/70"
                  />
                </div>
                <div>
                  <label htmlFor="email" className="block text-xs text-[#CBC6DE] mb-1">
                    Email *
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/70"
                  />
                </div>
                <div>
                  <label htmlFor="phone" className="block text-xs text-[#CBC6DE] mb-1">
                    WhatsApp number (optional)
                  </label>
                  <input
                    id="phone" type="tel" required={whatsappOptIn}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98112 23344"
                    className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/70"
                  />
                </div>
                <div>
                  <label htmlFor="bedtime" className="block text-xs text-[#CBC6DE] mb-1">
                    Usual bedtime (IST)
                  </label>
                  <input
                    id="bedtime" required
                    type="time"
                    value={bedtime}
                    onChange={(e) => setBedtime(e.target.value)}
                    className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm text-[#FFF6E7] focus:outline-none focus:border-[#F3CD87]/70"
                  />
                  <div className="text-[11px] text-[#B4AECA] mt-1">
                    Night 2 reminder lands 45 min before this, never after.
                  </div>
                </div>
                <div>
                  <label htmlFor="city" className="block text-xs text-[#CBC6DE] mb-1">
                    City
                  </label>
                  <input
                    id="city" required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Gurugram"
                    className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm text-[#FFF6E7] focus:outline-none focus:border-[#F3CD87]/70"
                  />
                </div>
                <div>
                  <label htmlFor="pincode" className="block text-xs text-[#CBC6DE] mb-1">
                    Pincode (checks Wave 1 delivery)
                  </label>
                  <input
                    id="pincode" required pattern="[1-9][0-9]{5}" inputMode="numeric"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="122001"
                    maxLength={6}
                    className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm font-mono text-[#FFF6E7] focus:outline-none focus:border-[#F3CD87]/70"
                  />
                </div>
              </div>

              {/* Honeypot anti-bot field (hidden from humans) */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input
                  id="website"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              {external.length>0 && <label className="flex gap-3 rounded-2xl p-4 border border-[#F3CD87]/40 text-sm">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={allowCloud} onChange={e=>setCloud(e.target.checked)}/>
                <span>Optional · Allow {external.map(p=>providers[p].name).join(", ")} to process my quiz summary, note, message drafts and future replies. Free text may contain personal information. Leave unchecked for on-device processing.</span>
              </label>}
              {/* Clear consent checkboxes (WhatsApp UNTICKED by default!) */}
              <div className="space-y-2.5 rounded-2xl border border-[#F4E8D6]/10 bg-[#12102C]/75 p-4">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#DDD9EE] leading-relaxed">
                  <input
                    type="checkbox" required checked={emailConsent}
                    onChange={(e) => setEmailConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#F3CD87] rounded"
                  />
                  <span>
                    Save my result and prepare my welcome email here. I’ll confirm separately for launch updates.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#CBC6DE] leading-relaxed">
                  <input
                    type="checkbox"
                    checked={whatsappOptIn}
                    onChange={(e) => setWhatsappOptIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#9FD1BC] rounded"
                  />
                  <span>
                    Preview my WhatsApp reminders on this device.
                  </span>
                </label>
              </div>

              {challenge && <label>Quick check <input inputMode="numeric" className="border p-2 rounded" value={solution} onChange={e=>solve(e.target.value)} required/></label>}
              {error && (
                <div className="rounded-xl border border-[#E07A68]/40 bg-[#E07A68]/12 px-4 py-2.5 text-sm text-[#F2A799]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#F3CD87] px-6 py-3.5 text-sm font-semibold text-[#0C0A21] hover:bg-[#E2B588] disabled:opacity-60 transition cursor-pointer"
              >
                {submitting ? "Reading your note & building your card..." : "Join & see my result"}
                <ArrowRight className="h-4 w-4" />
              </button>

              <p className="text-[11px] text-center text-[#B4AECA]">
                Delete your data anytime on your result page.
              </p></div>}
            </form>
          )}
        </div>
      </section>

      <p className="text-center text-sm mt-5 text-[#CBC6DE]">A self-reported reflection. This check cannot diagnose a condition.</p>
    </div>
  );
}
