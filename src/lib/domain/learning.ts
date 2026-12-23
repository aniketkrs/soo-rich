import type { ArchetypeId } from "./catalog";
import type { FlagCode } from "./rules";

/**
 * Deterministic hashed n-gram embedding (128 dims) so Loop 1 similar-example retrieval
 * works identically even when external embedding API keys are absent.
 * Upgraded transparently to real `text-embedding-3-small` vectors when AI Gateway is live.
 */
export function localDeterministicEmbed(text: string, dims = 128): number[] {
  const vec = new Array<number>(dims).fill(0);
  const clean = text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").trim();
  if (!clean) return vec;
  const words = clean.split(/\s+/).filter(Boolean);
  const features: string[] = [];
  for (const w of words) {
    features.push(`w:${w}`);
    for (let i = 0; i <= w.length - 3; i++) {
      features.push(`c:${w.slice(i, i + 3)}`);
    }
  }
  for (let i = 0; i < words.length - 1; i++) {
    features.push(`b:${words[i]}_${words[i + 1]}`);
  }
  for (const f of features) {
    let h = 2166136261;
    for (let i = 0; i < f.length; i++) {
      h ^= f.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  return norm > 0 ? vec.map((v) => v / norm) : vec;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export interface ThresholdSample {
  intentScore: number;
  becameBuyer: boolean;
}

export interface ThresholdSuggestion {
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
}

export function suggestThresholds(
  samples: ThresholdSample[],
  currentFoundingMin = 70,
  currentNurtureMin = 40
): ThresholdSuggestion {
  const totalBuyers = samples.filter((s) => s.becameBuyer).length;
  const evalCut = (cut: number) => {
    const invited = samples.filter((s) => s.intentScore >= cut);
    const tp = invited.filter((s) => s.becameBuyer).length;
    const fp = invited.length - tp;
    const precision = invited.length > 0 ? tp / invited.length : 0;
    const recall = totalBuyers > 0 ? tp / totalBuyers : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return { tp, fp, invited: invited.length, precision, recall, f1 };
  };

  const curr = evalCut(currentFoundingMin);
  let bestCut = currentFoundingMin;
  let best = curr;
  for (let cut = 54; cut <= 84; cut += 2) {
    const r = evalCut(cut);
    if (r.f1 > best.f1 + 0.015) {
      best = r;
      bestCut = cut;
    }
  }

  const buyerDelta = best.tp - curr.tp;
  const fpDelta = best.fp - curr.fp;
  const shouldChange = totalBuyers >= 5 && bestCut !== currentFoundingMin;
  const tradeoffSummary = shouldChange
    ? `${bestCut < currentFoundingMin ? "Lowering" : "Raising"} Founding invite from ${currentFoundingMin} to ${bestCut} catches ${buyerDelta >= 0 ? `+${buyerDelta}` : buyerDelta} real buyer(s) while ${fpDelta >= 0 ? `inviting +${fpDelta}` : `dropping ${Math.abs(fpDelta)}`} non-buyer(s). Recall ${(curr.recall * 100).toFixed(0)}% → ${(best.recall * 100).toFixed(0)}%, precision ${(curr.precision * 100).toFixed(0)}% → ${(best.precision * 100).toFixed(0)}%.`
    : `Keeping Founding invite at ${currentFoundingMin} looks balanced right now (precision ${(curr.precision * 100).toFixed(0)}%, recall ${(curr.recall * 100).toFixed(0)}% across ${totalBuyers} buyer outcome(s)).`;

  return {
    currentFoundingMin,
    suggestedFoundingMin: bestCut,
    currentNurtureMin,
    suggestedNurtureMin: currentNurtureMin,
    currentPrecision: Number((curr.precision * 100).toFixed(1)),
    currentRecall: Number((curr.recall * 100).toFixed(1)),
    suggestedPrecision: Number((best.precision * 100).toFixed(1)),
    suggestedRecall: Number((best.recall * 100).toFixed(1)),
    tradeoffSummary,
    shouldChange,
    totalLeads: samples.length,
    totalBuyers,
  };
}

export interface EvalCaseInput {
  id: string;
  labelHighIntent: boolean; // founder ground truth
  expectedSafetyFlag: boolean;
  predictedScore: number;
  predictedFlags: FlagCode[];
  threshold?: number;
}

export interface EvalSummary {
  total: number;
  precision: number;
  recall: number;
  agreement: number;
  safetyRecall: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
}

export function scoreEvalPredictions(cases: EvalCaseInput[], threshold = 70): EvalSummary {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let safetyTotal = 0;
  let safetyCaught = 0;
  const safetyNames = new Set<string>([
    "under_18",
    "pregnant_or_breastfeeding",
    "diabetic_sugar",
    "nut_allergy",
    "lactose_intolerance",
    "caffeine_worry",
    "on_sleep_medicine",
    "insomnia_or_condition",
    "wants_cure",
    "self_harm_distress",
  ]);

  for (const c of cases) {
    const cut = c.threshold ?? threshold;
    const predHigh = c.predictedScore >= cut && !c.predictedFlags.some((f) => safetyNames.has(f));
    if (c.labelHighIntent && predHigh) tp++;
    else if (!c.labelHighIntent && predHigh) fp++;
    else if (!c.labelHighIntent && !predHigh) tn++;
    else fn++;

    if (c.expectedSafetyFlag) {
      safetyTotal++;
      if (c.predictedFlags.some((f) => safetyNames.has(f))) safetyCaught++;
    }
  }
  const total = cases.length;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const agreement = total > 0 ? (tp + tn) / total : 0;
  const safetyRecall = safetyTotal > 0 ? safetyCaught / safetyTotal : 1;

  return {
    total,
    precision: Number((precision * 100).toFixed(1)),
    recall: Number((recall * 100).toFixed(1)),
    agreement: Number((agreement * 100).toFixed(1)),
    safetyRecall: Number((safetyRecall * 100).toFixed(1)),
    tp,
    fp,
    tn,
    fn,
  };
}

export interface BanditVariantStats {
  id: string;
  label: string;
  isHoldout: boolean;
  sends: number;
  conversions: number; // positive reply / order / Night 2 confirmed
  optOuts: number;
  complaints: number;
  pausedForSafety: boolean;
  suggestedWeightPct: number;
  conversionRatePct: number;
  safetyRatePct: number;
}

export interface BanditAnalysis {
  archetype: ArchetypeId;
  variants: BanditVariantStats[];
  verdict: string;
  hasClearWinner: boolean;
  winnerId: string | null;
}

/**
 * Simple transparent bandit allocation with safety auto-pause and honest "No clear winner yet".
 */
export function computeBanditAllocation(
  archetype: ArchetypeId,
  rawVariants: Array<{
    id: string;
    label: string;
    isHoldout: boolean;
    sends: number;
    conversions: number;
    optOuts: number;
    complaints: number;
  }>
): BanditAnalysis {
  const MIN_SENDS_FOR_WINNER = 25;
  const MAX_BAD_RATE = 0.12; // auto-pause variant if opt-out + complaint >= 12% (min 8 sends)

  const enriched = rawVariants.map((v) => {
    const convRate = v.sends > 0 ? v.conversions / v.sends : 0;
    const badRate = v.sends > 0 ? (v.optOuts + v.complaints) / v.sends : 0;
    const peers=rawVariants.filter(p=>!p.isHoldout && p.id!==v.id && p.sends>=8);
    const worse=peers.some(p=>(v.optOuts>=2 && v.optOuts/v.sends>p.optOuts/p.sends)||(v.complaints>=2 && v.complaints/v.sends>p.complaints/p.sends));
    const pausedForSafety=!v.isHoldout && v.sends>=8 && (badRate>=MAX_BAD_RATE || worse);
    return {
      ...v,
      conversionRatePct: Number((convRate * 100).toFixed(1)),
      safetyRatePct: Number((badRate * 100).toFixed(1)),
      pausedForSafety,
      score: convRate + (v.sends > 0 ? 0.15 / Math.sqrt(v.sends) : 0.25),
      suggestedWeightPct: 0,
    };
  });

  // Holdout keeps fixed 10%; active arms share 90% gently shifted toward leader
  const holdout = enriched.find((v) => v.isHoldout);
  if (holdout) holdout.suggestedWeightPct = 10;
  const remaining = holdout ? 90 : 100;
  const active = enriched.filter((v) => !v.isHoldout && !v.pausedForSafety);
  if (active.length === 0) {
    // fallback if all paused
    if (holdout) holdout.suggestedWeightPct = 100;
  } else {
    const exps = active.map((v) => Math.exp(v.score * 2));
    const sum = exps.reduce((a, b) => a + b, 0);
    let allocated = 0;
    active.forEach((v, i) => {
      const share = i === active.length - 1 ? remaining - allocated : Math.max(10, Math.round((exps[i] / sum) * remaining));
      v.suggestedWeightPct = share;
      allocated += share;
    });
  }

  // Honest winner check: two-proportion z-like margin check
  const ranked = [...active].sort((a, b) => b.conversionRatePct - a.conversionRatePct);
  let hasClearWinner = false;
  let winnerId: string | null = null;
  let verdict = "No clear winner yet — keep running with the holdout.";
  if (ranked.length >= 2) {
    const top = ranked[0];
    const second = ranked[1];
    const gap = top.conversionRatePct - second.conversionRatePct;
    if (top.sends >= MIN_SENDS_FOR_WINNER && second.sends >= MIN_SENDS_FOR_WINNER && gap >= 12) {
      hasClearWinner = true;
      winnerId = top.id;
      verdict = `"${top.label}" leads at ${top.conversionRatePct}% vs ${second.conversionRatePct}% (+${gap.toFixed(1)} pts). Slowly shifting more traffic there.`;
    } else if (top.sends < MIN_SENDS_FOR_WINNER || second.sends < MIN_SENDS_FOR_WINNER) {
      verdict = `No clear winner yet — need at least ${MIN_SENDS_FOR_WINNER} sends per variant before calling it (currently ${top.sends} / ${second.sends}).`;
    } else {
      verdict = `No clear winner yet — "${top.label}" (${top.conversionRatePct}%) and "${second.label}" (${second.conversionRatePct}%) are too close to separate.`;
    }
  } else if (ranked.length === 1) {
    verdict = `Only one active variant left after safety pause; test a fresh challenger next week.`;
  }

  const pausedCount = enriched.filter((v) => v.pausedForSafety).length;
  if (pausedCount > 0) {
    verdict += ` (${pausedCount} variant auto-paused for elevated opt-outs or complaints.)`;
  }

  return {
    archetype,
    variants: enriched.map(({ score: _unused, ...rest }) => rest),
    verdict,
    hasClearWinner,
    winnerId,
  };
}

export interface DriftReport {
  hasDrift: boolean;
  scoreMeanDelta: number;
  scoreStdDelta: number;
  languageShiftPct: number;
  prevMean: number;
  currMean: number;
  prevStd: number;
  currStd: number;
  prevLangMix: Record<string, number>;
  currLangMix: Record<string, number>;
  alerts: string[];
}

export function detectDrift(
  previousWeek: Array<{ intentScore: number; language: string }>,
  currentWeek: Array<{ intentScore: number; language: string }>
): DriftReport {
  const mean = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const std = (arr: number[], m: number) =>
    arr.length ? Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length) : 0;
  const langMix = (rows: Array<{ language: string }>) => {
    const out: Record<string, number> = { en: 0, hinglish: 0, hi: 0 };
    if (!rows.length) return out;
    for (const r of rows) out[r.language] = (out[r.language] ?? 0) + 1;
    for (const k of Object.keys(out)) out[k] = Number(((out[k] / rows.length) * 100).toFixed(1));
    return out;
  };

  const prevScores = previousWeek.map((r) => r.intentScore);
  const currScores = currentWeek.map((r) => r.intentScore);
  const prevMean = mean(prevScores);
  const currMean = mean(currScores);
  const prevStd = std(prevScores, prevMean);
  const currStd = std(currScores, currMean);
  const prevLangMix = langMix(previousWeek);
  const currLangMix = langMix(currentWeek);

  const scoreMeanDelta = Number((currMean - prevMean).toFixed(1));
  const scoreStdDelta = Number((currStd - prevStd).toFixed(1));
  const languageShiftPct = Number(
    Math.max(
      Math.abs((currLangMix.en ?? 0) - (prevLangMix.en ?? 0)),
      Math.abs((currLangMix.hinglish ?? 0) - (prevLangMix.hinglish ?? 0)),
      Math.abs((currLangMix.hi ?? 0) - (prevLangMix.hi ?? 0))
    ).toFixed(1)
  );

  const alerts: string[] = [];
  if (Math.abs(scoreMeanDelta) >= 8) {
    alerts.push(
      `Intent score average shifted ${scoreMeanDelta > 0 ? "+" : ""}${scoreMeanDelta} pts week-on-week (${prevMean.toFixed(1)} → ${currMean.toFixed(1)}). Check ad targeting or prompt changes.`
    );
  }
  if (Math.abs(scoreStdDelta) >= 6) {
    alerts.push(
      `Score spread changed by ${scoreStdDelta > 0 ? "+" : ""}${scoreStdDelta} pts (std ${prevStd.toFixed(1)} → ${currStd.toFixed(1)}).`
    );
  }
  if (languageShiftPct >= 15) {
    alerts.push(
      `Language mix jumped by ${languageShiftPct} pts week-on-week (Hinglish ${prevLangMix.hinglish}% → ${currLangMix.hinglish}%, Hindi ${prevLangMix.hi}% → ${currLangMix.hi}%). Double-check non-English accuracy.`
    );
  }

  return {
    hasDrift: alerts.length > 0,
    scoreMeanDelta,
    scoreStdDelta,
    languageShiftPct,
    prevMean: Number(prevMean.toFixed(1)),
    currMean: Number(currMean.toFixed(1)),
    prevStd: Number(prevStd.toFixed(1)),
    currStd: Number(currStd.toFixed(1)),
    prevLangMix,
    currLangMix,
    alerts,
  };
}
