import { FounderShell } from "@/components/FounderShell";
import { PrecedenceLadder } from "@/components/PrecedenceLadder";
import { ActorBadge } from "@/components/Badge";
import { APPROVED_CLAIMS_LIBRARY, BLOCKED_CLAIM_PATTERNS } from "@/lib/domain/catalog";
import { ShieldCheck, Ban } from "lucide-react";

const WORKFLOW_STEPS = [
  { step: "1. Capture quiz & form", owner: "rule" as const, why: "Fixed 5-tap map calculates sleep score & archetype. Prefills concern so we never ask twice.", fallback: "Deterministic always." },
  { step: "2. Hygiene, spam & dedup merge", owner: "rule" as const, why: "Regex phone check, disposable email blocklist, honeypot, timing, pincode lookup, email/phone merge.", fallback: "Deterministic always — zero AI tokens wasted." },
  { step: "3. Self-harm & allergen hard checks", owner: "rule" as const, why: "Under 18, pregnancy, diabetes, nut allergy, lactose, sleep meds, and distress phrases need zero guesswork.", fallback: "Runs BEFORE AI and overrides AI unconditionally." },
  { step: "4. Read open-text answer (EN / HI / Hinglish)", owner: "ai" as const, why: "Rules cannot understand mixed-language stories, subtle buying signals, gifting nuance, or honest quotes.", fallback: "A slow model leaves a rule score and a pending retry. Short answers get a follow-up." },
  { step: "5. Route lead (70+ / 40–69 / <40 / review)", owner: "rule" as const, why: "Exact thresholds, safety holds, pincode waitlists, and confidence < 0.6 gate must stay transparent and auditable.", fallback: "Deterministic always." },
  { step: "6. Draft 1:1 personal message", owner: "ai" as const, why: "Journey drafts use up to three approved examples. The model picks library lines and rules fill in the personal details.", fallback: "Approved Claims Library template." },
  { step: "7. Two-stage claim checker", owner: "human" as const, label: "Rules + AI", why: "Stage 1 blocks medical/efficacy regexes instantly. Stage 2 audits implied claims against the library.", fallback: "Any violation blocks send and swaps to safe copy." },
  { step: "8. Timing, sleep window & WhatsApp 24h", owner: "rule" as const, why: "Night 2 is scheduled 45 min before bedtime, never inside their sleep window. Enforces Meta's 24h template rule & STOP.", fallback: "Deterministic always." },
  { step: "9. Marketing approval & learning gates", owner: "human" as const, why: "The requested result goes into a local preview immediately. Marketing, threshold edits, and prompt promotions wait for a human.", fallback: "Never auto-promotes." },
  { step: "10. Tag replies & draft answers", owner: "ai" as const, why: "Sorts English, Hindi (Devanagari), and Hinglish replies across 7 touchpoints with sentiment & reorder score.", fallback: "Rule keyword tagger + safe support reply." },
  { step: "11. Weekly founder digest", owner: "ai" as const, why: "Turns raw metrics and real quoted replies into a crisp narrative and 3 concrete next-week experiments.", fallback: "Structured deterministic summary." },
  { step: "12. Cost cap & audit log", owner: "rule" as const, why: "Local inference has no provider fee. Lead decisions include the input, prompt version and output. Approval is recorded separately.", fallback: "Switches to rules once daily cap is hit." },
];

export default function AiVsRulesPage() {
  return (
    <FounderShell wide>
      <div className="space-y-8">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap gap-2">
            <ActorBadge actor="rule" label="Rules = fixed, exact, free" />
            <ActorBadge actor="ai" label="AI = messy language & 1:1 writing" />
            <ActorBadge actor="human" label="Human = judgment & approval" />
          </div>
          <h1 className="font-serif text-4xl sm:text-[44px] leading-[1.06] text-[#FFF6E7]">AI vs Rules</h1>
          <p className="text-sm text-[#CBC6DE]">
            AI is used only where fixed rules break down. Every step shows who owns it, why, and what happens if the LLM is slow or down.
          </p>
        </div>

        <PrecedenceLadder />

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {WORKFLOW_STEPS.map((s) => (
            <div key={s.step} className="card-night rounded-2xl p-5 space-y-2.5 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-sm text-[#FFF6E7]">{s.step}</span>
                <ActorBadge actor={s.owner} label={s.label} />
              </div>
              <p className="text-xs text-[#DDD9EE] leading-relaxed flex-1">{s.why}</p>
              <div className="text-[11px] text-[#B6B1CE] pt-2 border-t border-[#F4E8D6]/8">
                Fallback: {s.fallback}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 card-night rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#BCE5D4]">
              <ShieldCheck className="h-5 w-5" />
              <h2 className="font-serif text-2xl text-[#FFF6E7]">
                Approved Claims Library ({APPROVED_CLAIMS_LIBRARY.length} lines)
              </h2>
            </div>
            <p className="text-xs text-[#BBB6D4]">
              Messages drafted by AI may only draw product and brand claims from this list. Zero health or efficacy claims exist here.
            </p>
            <div className="space-y-2">
              {APPROVED_CLAIMS_LIBRARY.map((c) => (
                <div key={c.id} className="rounded-xl border border-[#F4E8D6]/8 bg-[#12102C] px-3.5 py-2.5 text-xs flex items-start justify-between gap-3">
                  <span className="text-[#EDE3D6]">{c.text}</span>
                  <span className="font-mono text-[10px] text-[#9FD1BC] shrink-0 uppercase">{c.category}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="lg:col-span-5 card-night rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#F2A799]">
              <Ban className="h-5 w-5" />
              <h2 className="font-serif text-2xl text-[#FFF6E7]">Blocked Claim Rules</h2>
            </div>
            <p className="text-xs text-[#BBB6D4]">
              Any draft containing these patterns (English, Hinglish, or Hindi) is blocked before it can be sent.
            </p>
            <div className="space-y-2">
              {BLOCKED_CLAIM_PATTERNS.map((p) => (
                <div key={p.id} className="rounded-xl border border-[#E07A68]/25 bg-[#E07A68]/8 px-3.5 py-2.5 text-xs space-y-0.5">
                  <div className="font-medium text-[#F2A799]">{p.reason}</div>
                  <div className="font-mono text-[10px] text-[#CBC6DE] break-all">{p.pattern.source}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </FounderShell>
  );
}
