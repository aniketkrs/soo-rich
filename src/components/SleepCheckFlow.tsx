"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, ArrowLeft, Check } from "lucide-react";
import { ARCHETYPES, QUIZ_QUESTIONS } from "@/lib/domain/catalog";
import { getNight2ReminderTime, scoreQuiz, type QuizAnswers } from "@/lib/domain/rules";
import { LiveCountersBar, type LiveMetrics } from "./LiveCountersBar";
import { providers, type Provider, type ConnectionView } from "@/lib/ai/providers";
import { Button } from "./ui/button";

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

  const [started, start] = useState(false);
  const [contact, setContact] = useState(false);
  const [external, setExternal] = useState<Provider[]>([]);
  const [allowCloud, setCloud] = useState(false);
  useEffect(() => {
    if (!contact) return;
    setCloud(false);
    fetch("/api/connections", { cache: "no-store" })
      .then((r) => r.json())
      .then((v: ConnectionView) =>
        setExternal([...new Set(Object.values(v.plan).filter((p) => p !== "ollama"))])
      )
      .catch(() => setExternal([]));
  }, [contact]);

  const [step, setStep] = useState<number>(0); // 0..4 quiz, 5 = open words / contact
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
  const [challenge, challengeSet] = useState("");
  const [solution, solve] = useState("");
  const [website, setWebsite] = useState(""); // honeypot

  useEffect(() => {
    setFormLoadedAt(Date.now());
  }, []);

  const quizResult = useMemo(() => scoreQuiz(answers), [answers]);
  const archetype = ARCHETYPES[quizResult.archetype];
  const reminderTime = useMemo(() => getNight2ReminderTime(bedtime), [bedtime]);

  const currentQ = QUIZ_QUESTIONS[step];
  const progressStep = step + 1 + Number(contact); // 1..7

  function handleSelectOption(questionId: string, value: string) {
    const next = { ...answers, [questionId]: value };
    setAnswers(next);
    if (step < QUIZ_QUESTIONS.length - 1) {
      setTimeout(() => setStep(step + 1), 160);
    } else {
      setTimeout(() => {
        void fetch("/api/completion", { method: "POST" });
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
          emailConsent,
          cloudConsent: allowCloud ? external : [],
          whatsappOptIn,
          openAnswer,
          quizAnswers: answers,
          referredByCode: refCode || null,
          website,
          challenge,
          solution,
          formLoadedAt,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.challenge) {
          challengeSet(json.challenge);
          solve("");
        }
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

  if (!started) {
    return (
      <>
        <section className="hero">
          <div className="scene" aria-hidden="true" />
          <div className="hero-copy max-w-xl">
            <p className="eyebrow">
              <span /> Tomorrow starts tonight
            </p>
            <h1>
              How rich is
              <br />
              <em>your sleep?</em>
            </h1>
            <p className="invite">
              Take the 60-second sleep check.
              <br />
              Watch what happens next.
            </p>
            <Button
              className="gold"
              onClick={() => {
                start(true);
                window.scrollTo(0, 0);
              }}
            >
              Start my sleep check <ArrowRight size={19} />
            </Button>
            <p className="caption">
              {refCode ? "A friend shared this sleep check with you. " : ""}
              Five questions · A personal card to keep · Self-reported reflection, not medical advice
            </p>
          </div>
        </section>

        <section className="pulse">
          <div className="pulse-label">
            <span>Waitlist pulse</span>
            <span className="!text-[11px] !tracking-normal !normal-case rounded-full border border-[#F3CD87]/40 bg-[#F3CD87]/12 px-2.5 py-0.5 font-sans !text-[#F8D89B] before:!hidden">
              Local activity · includes simulated data
            </span>
          </div>
          <LiveCountersBar audience="user" initialMetrics={initialMetrics} />
        </section>
      </>
    );
  }

  return (
    <div className="check-wrap">
      <section className="mx-auto max-w-2xl">
        <div className="card-night rounded-3xl p-5 sm:p-9">
          <div className="flex items-center gap-4 mb-6">
            <span
              className="phase shrink-0"
              style={{
                background: `linear-gradient(90deg, #f3cd87 ${(progressStep * 100) / 7}%, #353056 0)`,
              }}
            />
            <div className="flex-1 min-w-0">
              <div className="eyebrow mb-1.5" aria-live="polite">
                Step {progressStep} of 7
              </div>
              <progress className="w-full h-1.5 rounded-full overflow-hidden" value={progressStep} max={7} />
            </div>
            <button
              type="button"
              className="min-h-[44px] px-2 text-sm text-[#CBC6DE] hover:text-[#FFF6E7]"
              onClick={() => {
                start(false);
                setContact(false);
                setStep(0);
                setAnswers({});
              }}
            >
              Exit
            </button>
          </div>

          {step < QUIZ_QUESTIONS.length && currentQ ? (
            <div className="space-y-5 arrive" key={step}>
              <div className="space-y-2">
                <h2 className="font-serif text-3xl sm:text-[40px] text-[#FFF6E7] leading-[1.12]">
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
                      className={`w-full min-h-[60px] text-left rounded-2xl border px-4 py-3.5 transition flex items-center justify-between gap-3 cursor-pointer ${
                        selected
                          ? "border-[#F3CD87] bg-[#F3CD87]/14"
                          : "border-[#F4E8D6]/12 bg-[#0F0D27]/90 hover:border-[#F3CD87]/45 hover:bg-[#241F48]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[15px] font-medium text-[#FFF6E7]">{opt.label}</div>
                        <div className={`text-xs mt-0.5 ${selected ? "text-[#F8D89B]" : "text-[#BBB6D4]"}`}>
                          {opt.hint}
                        </div>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          selected
                            ? "border-[#F3CD87] bg-[#F3CD87] text-[#1B1530]"
                            : "border-[#F4E8D6]/25"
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
                  onClick={() => (step ? setStep(step - 1) : start(false))}
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-[#CBC6DE] hover:text-[#FFF6E7] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" /> Back
                </button>
                <span className="text-xs text-[#A7A1C0]">Tap an option to continue</span>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                if (contact) handleSubmit(e);
                else {
                  e.preventDefault();
                  setContact(true);
                }
              }}
              className="space-y-5"
            >
              {/* Carried forward summary (NEVER ask concern twice!) */}
              <div className="rounded-2xl border border-[#F3CD87]/35 bg-gradient-to-br from-[#2C2560] to-[#171432] p-4 sm:p-5 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F3CD87]">
                      {archetype.badgeSymbol} Story saved — never asked twice
                    </div>
                    <div className="font-serif text-2xl sm:text-[26px] text-[#FFF6E7] leading-tight">
                      {archetype.name}{" "}
                      <span className="font-mono text-sm text-[#9FD1BC] ml-1">
                        · Score {quizResult.sleepScore}/100
                      </span>
                    </div>
                    <p className="text-xs text-[#CBC6DE]">
                      Concern saved: <span className="text-[#FFF6E7]">{quizResult.primaryConcern}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setContact(false);
                      setStep(0);
                    }}
                    className="min-h-[36px] text-xs text-[#CBC6DE] hover:text-[#FFF6E7] underline underline-offset-4 shrink-0 self-start sm:self-center cursor-pointer"
                  >
                    Retake quiz
                  </button>
                </div>

                {contact && openAnswer.trim() && (
                  <blockquote className="rounded-xl border border-[#F4E8D6]/12 bg-[#0F0D27]/70 px-3.5 py-2.5 text-xs text-[#EDE3D6] leading-relaxed">
                    &ldquo;{openAnswer.trim()}&rdquo;
                  </blockquote>
                )}
              </div>

              {!contact ? (
                <div className="space-y-5 arrive">
                  <div className="space-y-2">
                    <label
                      htmlFor="openAnswer"
                      className="block font-serif text-2xl sm:text-[32px] leading-[1.15] text-[#FFF6E7]"
                    >
                      What does a bad night look like for you, and what have you tried?
                    </label>
                    <p className="text-xs sm:text-sm text-[#BBB6D4]">
                      English, Hindi (देवनागरी), or Hinglish — write however you speak. We never ask your sleep concern again.
                    </p>
                    <textarea
                      id="openAnswer"
                      maxLength={4000}
                      rows={4}
                      value={openAnswer}
                      onChange={(e) => setOpenAnswer(e.target.value)}
                      placeholder="e.g. Late calls ke baad dimag chalta rehta hai. Tried melatonin gummies, didn't like the taste..."
                      className="w-full rounded-2xl border border-[#F4E8D6]/16 bg-[#0F0D27] px-4 py-3 text-[15px] leading-relaxed text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/70 resize-y"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-[#B4AECA] mr-1">Try sample:</span>
                      {SAMPLE_NOTES.map((s) => (
                        <button
                          key={s.label}
                          type="button"
                          onClick={() => setOpenAnswer(s.text)}
                          className="min-h-[36px] rounded-full border border-[#F4E8D6]/14 bg-[#FFF6E7]/6 px-3 py-1 text-[11px] text-[#D2CDE4] hover:border-[#F3CD87]/45 hover:text-[#FFF6E7] transition cursor-pointer"
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setStep(step - 1)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-[#CBC6DE] hover:text-[#FFF6E7] cursor-pointer"
                    >
                      <ArrowLeft className="h-4 w-4" /> Back
                    </button>
                    <Button
                      className="gold"
                      onClick={() => {
                        setContact(true);
                        window.scrollTo(0, 0);
                      }}
                    >
                      Save my score <ArrowRight size={18} />
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5 arrive">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setContact(false)}
                      className="inline-flex min-h-[36px] items-center gap-1 text-xs text-[#CBC6DE] hover:text-[#FFF6E7] cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Edit my note
                    </button>
                    <span className="text-[11px] text-[#BBB6D4]">Local waitlist preview</span>
                  </div>

                  <p className="text-sm text-[#CBC6DE]">
                    Join the local waitlist. Your note stays on this device unless you opt in to cloud processing below.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="name" className="block text-xs font-medium text-[#CBC6DE] mb-1.5">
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
                      <label htmlFor="email" className="block text-xs font-medium text-[#CBC6DE] mb-1.5">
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
                      <label htmlFor="city" className="block text-xs font-medium text-[#CBC6DE] mb-1.5">
                        City *
                      </label>
                      <input
                        id="city"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Gurugram"
                        className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm text-[#FFF6E7] focus:outline-none focus:border-[#F3CD87]/70"
                      />
                    </div>
                    <div>
                      <label htmlFor="pincode" className="block text-xs font-medium text-[#CBC6DE] mb-1.5">
                        Pincode * (checks Phase 1 delivery)
                      </label>
                      <input
                        id="pincode"
                        required
                        pattern="[1-9][0-9]{5}"
                        inputMode="numeric"
                        value={pincode}
                        onChange={(e) => setPincode(e.target.value)}
                        placeholder="122001"
                        maxLength={6}
                        className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm font-mono text-[#FFF6E7] focus:outline-none focus:border-[#F3CD87]/70"
                      />
                    </div>
                    <div>
                      <label htmlFor="phone" className="block text-xs font-medium text-[#CBC6DE] mb-1.5">
                        WhatsApp number (optional)
                      </label>
                      <input
                        id="phone"
                        type="tel"
                        required={whatsappOptIn}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="98112 23344"
                        className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm text-[#FFF6E7] placeholder:text-[#A59EBE] focus:outline-none focus:border-[#F3CD87]/70"
                      />
                    </div>
                    <div>
                      <label htmlFor="bedtime" className="block text-xs font-medium text-[#CBC6DE] mb-1.5">
                        Usual bedtime (IST) *
                      </label>
                      <input
                        id="bedtime"
                        required
                        type="time"
                        value={bedtime}
                        onChange={(e) => setBedtime(e.target.value)}
                        className="w-full rounded-xl border border-[#F4E8D6]/14 bg-[#0F0D27] px-3.5 py-2.5 text-sm font-mono text-[#FFF6E7] focus:outline-none focus:border-[#F3CD87]/70"
                      />
                      <div className="text-[11px] text-[#BCE5D4] mt-1">
                        Night 2 reminder lands at {reminderTime} (45 min before, never after).
                      </div>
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

                  {external.length > 0 && (
                    <label className="flex gap-3 rounded-2xl p-4 border border-[#F3CD87]/40 bg-[#F3CD87]/8 text-xs text-[#EDE3D6] leading-relaxed cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-5 w-5 shrink-0 accent-[#F3CD87]"
                        checked={allowCloud}
                        onChange={(e) => setCloud(e.target.checked)}
                      />
                      <span>
                        Optional · Allow {external.map((p) => providers[p].name).join(", ")} to process my quiz summary, note, message drafts and future replies. Free text may contain personal information. Leave unchecked for on-device processing.
                      </span>
                    </label>
                  )}

                  {/* Clear consent checkboxes (WhatsApp UNTICKED by default!) */}
                  <div className="space-y-3 rounded-2xl border border-[#F4E8D6]/12 bg-[#0F0D27]/90 p-4">
                    <label className="flex items-start gap-3 cursor-pointer text-xs text-[#DDD9EE] leading-relaxed">
                      <input
                        type="checkbox"
                        required
                        checked={emailConsent}
                        onChange={(e) => setEmailConsent(e.target.checked)}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-[#F3CD87] rounded"
                      />
                      <span>
                        Save my result and prepare my welcome email here (local preview). I&apos;ll confirm separately for launch updates.
                      </span>
                    </label>
                    <label className="flex items-start gap-3 cursor-pointer text-xs text-[#CBC6DE] leading-relaxed">
                      <input
                        type="checkbox"
                        checked={whatsappOptIn}
                        onChange={(e) => setWhatsappOptIn(e.target.checked)}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-[#9FD1BC] rounded"
                      />
                      <span>
                        Preview my WhatsApp reminders on this device. (Unticked by default)
                      </span>
                    </label>
                  </div>

                  {challenge && (
                    <label className="block text-xs text-[#DDD9EE] space-y-1.5">
                      <span>Quick check</span>
                      <input
                        inputMode="numeric"
                        className="w-full rounded-xl border border-[#F4E8D6]/16 bg-[#0F0D27] px-3.5 py-2.5 text-sm text-[#FFF6E7]"
                        value={solution}
                        onChange={(e) => solve(e.target.value)}
                        required
                      />
                    </label>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#E07A68]/45 bg-[#E07A68]/14 px-4 py-3 text-sm text-[#F2A799]"
                    >
                      {error}
                    </div>
                  )}

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="gold w-full h-[54px] text-base"
                  >
                    {submitting ? "Reading your note & building your card…" : "Join & see my result"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>

                  <p className="text-[11px] text-center text-[#B4AECA]">
                    Delete your data anytime on your result page. No founding-slot or price promise.
                  </p>
                </div>
              )}
            </form>
          )}
        </div>
      </section>

      <p className="text-center text-sm mt-5 text-[#CBC6DE]">
        A self-reported reflection. This check cannot diagnose a condition.
      </p>
    </div>
  );
}
