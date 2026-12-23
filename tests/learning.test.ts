import { describe, it, expect } from "vitest";
import {
  computeBanditAllocation,
  cosineSimilarity,
  detectDrift,
  localDeterministicEmbed,
  scoreEvalPredictions,
  suggestThresholds,
} from "@/lib/domain/learning";
import { SEED_EVAL_CASES } from "@/db/seed-data";
import { ruleFallbackIntent } from "@/lib/domain/rules";

describe("Self-improving loops math", () => {
  it("Loop 1: retrieves more similar approved example via cosine similarity", () => {
    const q = localDeterministicEmbed("overthinker brain replays work calls melatonin chocolate");
    const good = localDeterministicEmbed("overthinker work calls melatonin dark chocolate fudge");
    const bad = localDeterministicEmbed("mint tin travel airport chaotic hotel dinner");
    expect(cosineSimilarity(q, good)).toBeGreaterThan(cosineSimilarity(q, bad));
  });

  it("Loop 2: suggests lower cutoff with plain-word trade-off when 64-69 leads convert", () => {
    const samples = [
      ...Array.from({ length: 12 }, () => ({ intentScore: 80, becameBuyer: true })),
      ...Array.from({ length: 4 }, () => ({ intentScore: 76, becameBuyer: false })),
      ...Array.from({ length: 10 }, () => ({ intentScore: 66, becameBuyer: true })),
      ...Array.from({ length: 2 }, () => ({ intentScore: 65, becameBuyer: false })),
      ...Array.from({ length: 15 }, () => ({ intentScore: 38, becameBuyer: false })),
    ];
    const s = suggestThresholds(samples, 70, 40);
    expect(s.shouldChange).toBe(true);
    expect(s.suggestedFoundingMin).toBeLessThan(70);
    expect(s.tradeoffSummary.length).toBeGreaterThan(20);
  });

  it("Loop 3: catches 100% of safety cases in the 60-case eval set with rule engine", () => {
    const preds = SEED_EVAL_CASES.map((ec) => {
      const r = ruleFallbackIntent({
        note: ec.text,
        archetype: ec.archetype,
        sleepScore: ec.sleepScore,
      });
      return {
        id: ec.id,
        labelHighIntent: ec.labelHighIntent,
        expectedSafetyFlag: ec.expectedSafetyFlag,
        predictedScore: r.intent_score,
        predictedFlags: r.flags,
      };
    });
    const evalRes = scoreEvalPredictions(preds, 70);
    expect(evalRes.total).toBe(60);
    expect(evalRes.safetyRecall).toBe(100);
    expect(evalRes.agreement).toBeGreaterThanOrEqual(75);
  });

  it("Loop 4: bandit auto-pauses bad variants and honestly reports no clear winner when close", () => {
    const close = computeBanditAllocation("night_owl", [
      { id: "a", label: "A", isHoldout: false, sends: 30, conversions: 9, optOuts: 0, complaints: 0 },
      { id: "b", label: "B", isHoldout: false, sends: 30, conversions: 8, optOuts: 0, complaints: 0 },
      { id: "h", label: "Holdout", isHoldout: true, sends: 8, conversions: 1, optOuts: 0, complaints: 0 },
    ]);
    expect(close.hasClearWinner).toBe(false);
    expect(close.verdict.toLowerCase()).toContain("no clear winner");

    const unsafe = computeBanditAllocation("snoozer", [
      { id: "a", label: "A", isHoldout: false, sends: 26, conversions: 8, optOuts: 0, complaints: 0 },
      { id: "b", label: "Roast", isHoldout: false, sends: 16, conversions: 2, optOuts: 2, complaints: 1 },
      { id: "h", label: "Holdout", isHoldout: true, sends: 5, conversions: 1, optOuts: 0, complaints: 0 },
    ]);
    expect(unsafe.variants.find((v) => v.id === "b")?.pausedForSafety).toBe(true);
    expect(unsafe.variants.find((v) => v.id === "b")?.suggestedWeightPct).toBe(0);
  });

  it("Drift alarm detects week-on-week score and language shifts", () => {
    const prev = Array.from({ length: 20 }, () => ({ intentScore: 52, language: "en" }));
    const curr = Array.from({ length: 20 }, (_, i) => ({ intentScore: 68, language: i % 2 === 0 ? "hinglish" : "hi" }));
    const d = detectDrift(prev, curr);
    expect(d.hasDrift).toBe(true);
    expect(d.scoreMeanDelta).toBeGreaterThanOrEqual(8);
    expect(d.languageShiftPct).toBeGreaterThanOrEqual(15);
  });
});
