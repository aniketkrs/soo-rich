import "dotenv/config";
import crypto from "node:crypto";
import { count, sql } from "drizzle-orm";
import { ensureDbReady, getDbBackend, schema } from "./index";
import {
  SEED_EVAL_CASES,
  SEED_EXPERIMENTS,
  SEED_FEEDBACK_EXAMPLES,
  SEED_REPLY_TEMPLATES,
  buildSeedLeadBlueprints,
} from "./seed-data";
import { ALL_INITIAL_PROMPTS } from "@/lib/ai/prompts";
import {
  ARCHETYPES,
  PRODUCTS,
  type ArchetypeId,
  type ProductId,
} from "@/lib/domain/catalog";
import {
  detectLanguage,
  extractBuyerSignals,
  normalizeEmail,
  normalizePhone,
  routeLead,
  ruleFallbackIntent,
  type FlagCode,
} from "@/lib/domain/rules";
import {
  computeBanditAllocation,
  detectDrift,
  localDeterministicEmbed,
  scoreEvalPredictions,
} from "@/lib/domain/learning";

function uid(prefix: string, seedIdx: number): string {
  const hash = crypto.createHash("sha256").update(`${prefix}-${seedIdx}-soorich`).digest("hex").slice(0, 12);
  return `${prefix}_${hash}`;
}

export async function runSeedIfEmpty(force = false): Promise<{ seeded: boolean; leadsCount: number }> {
  const database = await ensureDbReady();
  return database.transaction(async db => {
  if (getDbBackend() === "postgres") await db.execute(sql`select pg_advisory_xact_lock(1834903722)`);
  const [{ value: existingLeads }] = await db.select({ value: count() }).from(schema.leads);
  if (!force && Number(existingLeads) > 0) {
    return { seeded: false, leadsCount: Number(existingLeads) };
  }

  // Seed Prompts (Loop 3) with realistic eval scores across v1 -> v2 -> v3
  const evalMetricsById: Record<string, { p: number; r: number; a: number; s: number; active: boolean; by: string | null }> = {
    "pv-intent-v1": { p: 68.4, r: 61.9, a: 71.7, s: 57.1, active: false, by: "Kanav (baseline)" },
    "pv-intent-v2": { p: 81.0, r: 81.0, a: 86.7, s: 85.7, active: false, by: "Kanav" },
    "pv-intent-v3": { p: 90.5, r: 90.5, a: 93.3, s: 100.0, active: true, by: "Kanav" },
    "pv-message-v1": { p: 0, r: 0, a: 0, s: 100, active: true, by: "Aniket" },
    "pv-claim-check-v1": { p: 0, r: 0, a: 0, s: 100, active: true, by: "Aniket" },
    "pv-reply-v1": { p: 0, r: 0, a: 0, s: 100, active: true, by: "Aniket" },
    "pv-digest-v1": { p: 0, r: 0, a: 0, s: 100, active: true, by: "Aniket" },
  };
  for (const pv of ALL_INITIAL_PROMPTS) {
    const m = evalMetricsById[pv.id] ?? { p: 0, r: 0, a: 0, s: 100, active: true, by: null };
    await db
      .insert(schema.promptVersions)
      .values({
        id: pv.id,
        task: pv.task,
        version: pv.version,
        label: pv.label,
        summary: pv.summary,
        systemPrompt: pv.systemPrompt,
        isActive: m.active,
        evalPrecision: m.p || null,
        evalRecall: m.r || null,
        evalAgreement: m.a || null,
        evalSafetyRecall: m.s || null,
        evalRanAt: new Date(Date.now() - (pv.id.endsWith("v1") ? 24 : pv.id.endsWith("v2") ? 14 : 4) * 86400000),
        approvedBy: m.by,
      })
      .onConflictDoNothing();
  }

  // Seed 60 hand-labelled eval cases
  for (const ec of SEED_EVAL_CASES) {
    await db.insert(schema.evalCases).values(ec).onConflictDoNothing();
  }

  // Run an authentic baseline eval snapshot on v3 (just to verify math)
  const v3Cases = SEED_EVAL_CASES.map((ec) => {
    const r = ruleFallbackIntent({
      note: ec.text,
      archetype: ec.archetype,
      sleepScore: ec.sleepScore,
      promptVersion: "intent-v3",
    });
    return {
      id: ec.id,
      labelHighIntent: ec.labelHighIntent,
      expectedSafetyFlag: ec.expectedSafetyFlag,
      predictedScore: r.intent_score,
      predictedFlags: r.flags,
    };
  });
  const ruleEval = scoreEvalPredictions(v3Cases, 70);

  // Seed bandit experiments across all 6 archetypes
  const groupedExp = new Map<ArchetypeId, typeof SEED_EXPERIMENTS>();
  for (const e of SEED_EXPERIMENTS) {
    groupedExp.set(e.archetype, [...(groupedExp.get(e.archetype) ?? []), e]);
  }
  for (const [arch, items] of groupedExp.entries()) {
    const analysis = computeBanditAllocation(arch, items);
    for (const v of analysis.variants) {
      const orig = items.find((i) => i.id === v.id)!;
      await db
        .insert(schema.experiments)
        .values({
          id: orig.id,
          archetype: orig.archetype,
          variantKey: orig.variantKey,
          label: orig.label,
          sampleLine: orig.sampleLine,
          isHoldout: orig.isHoldout,
          sends: orig.sends,
          conversions: orig.conversions,
          optOuts: orig.optOuts,
          complaints: orig.complaints,
          pausedForSafety: v.pausedForSafety,
          weightPct: v.suggestedWeightPct,
        })
        .onConflictDoNothing();
    }
  }

  // Seed Loop 1 feedback examples with deterministic embeddings
  for (let i = 0; i < SEED_FEEDBACK_EXAMPLES.length; i++) {
    const fx = SEED_FEEDBACK_EXAMPLES[i];
    await db
      .insert(schema.feedbackExamples)
      .values({
        id: uid("fb", i),
        archetype: fx.archetype,
        language: fx.language,
        inputContext: fx.inputContext,
        approvedMessage: fx.approvedMessage,
        originalMessage: fx.originalMessage ?? null,
        feedbackType: fx.feedbackType,
        reason: fx.reason,
        embeddingJson: localDeterministicEmbed(`${fx.archetype} ${fx.language} ${fx.inputContext}`),
        embeddingMode: "local_deterministic",
        createdAt: new Date(Date.now() - fx.daysAgo * 86400000),
      })
      .onConflictDoNothing();
  }

  // Seed 120 leads
  const blueprints = buildSeedLeadBlueprints();
  const seededLeadIds: string[] = [];
  const leadRowsForDriftPrev: Array<{ intentScore: number; language: string }> = [];
  const leadRowsForDriftCurr: Array<{ intentScore: number; language: string }> = [];

  for (let i = 0; i < blueprints.length; i++) {
    const bp = blueprints[i];
    const leadId = uid("lead", i);
    const publicToken = `seed-${crypto.createHash("sha256").update(`tok-${i}`).digest("hex").slice(0, 14)}`;
    const referralCode = `SR${String(i + 101).padStart(3, "0")}`;
    const createdAt = new Date(Date.now() - bp.daysAgo * 86400000 - (i % 9) * 3600000);
    const lang = bp.deleted ? "en" : detectLanguage(bp.openAnswer);
    const fallback = ruleFallbackIntent({
      note: bp.openAnswer,
      archetype: bp.archetype,
      preferredFormat: bp.preferredProduct,
      sleepScore: bp.sleepScore,
      promptVersion: i < 40 ? "intent-v3" : i < 80 ? "intent-v2" : "intent-v3",
    });

    const intentScore = bp.intentOverride ?? fallback.intent_score;
    const confidence = bp.confidenceOverride ?? fallback.confidence;
    const flags = Array.from(new Set([...fallback.flags, ...(bp.extraFlags ?? [])])) as FlagCode[];
    const emailConsent = bp.emailConsent ?? true;
    const routing = routeLead({
      intentScore,
      confidence,
      flags,
      optedIn: emailConsent,
      pincode: bp.pincode,
    });
    const bestProduct: ProductId = bp.preferredProduct ?? fallback.best_first_product;
    const arch = ARCHETYPES[bp.archetype];

    // Give a few leads referrals so leaderboard / live counter feels real
    const referralCount = i === 0 ? 4 : i === 14 ? 2 : i >= 30 && i < 42 && i % 3 === 0 ? 1 : 0;

    if (!bp.deleted && !bp.isSpam) {
      if (bp.daysAgo < 7) leadRowsForDriftCurr.push({ intentScore, language: lang });
      else if (bp.daysAgo < 14) leadRowsForDriftPrev.push({ intentScore, language: lang });
    }

    await db
      .insert(schema.leads)
      .values({
        id: leadId,
        publicToken,
        referralCode,
        referralCount,
        baseWaitlistPosition: Math.max(4, 125 - i + (intentScore >= 70 ? -25 : 0)),
        name: bp.deleted ? "Deleted User" : bp.name,
        email: normalizeEmail(bp.email),
        phone: bp.phone ? normalizePhone(bp.phone) : null,
        city: bp.city,
        pincode: bp.pincode,
        bedtime: bp.bedtime,
        language: lang,
        quizAnswersJson: {
          last_hour: bp.archetype === "overthinker" ? "racing_thoughts" : bp.archetype === "night_owl" ? "late_second_wind" : bp.archetype === "chaotic_sleeper" ? "no_pattern" : "checking_scores",
          wake_up: bp.archetype === "snoozer" ? "snooze_war" : bp.archetype === "im_fine" ? "five_hrs_fine" : "unrefreshed_7h",
          wind_down_taste: bestProduct === "hazelnut-premix" ? "hazelnut" : bestProduct === "evening-mint" ? "mint" : "fudge",
        },
        sleepScore: bp.sleepScore,
        primaryConcern: bp.archetype === "overthinker" ? "Overthinking at night" : bp.archetype === "chaotic_sleeper" ? "Irregular schedule" : "Waking unrefreshed after 7–8 hrs",
        archetype: bp.archetype,
        archetypeDetail: `${arch.name} — ${arch.tagline}`,
        openAnswer: bp.openAnswer,
        previousNotesJson: bp.mergedCount ? [{ text: "Earlier quiz submission: sleep feels flat after late calls", at: new Date(createdAt.getTime() - 5 * 86400000).toISOString() }] : [],
        mergedCount: bp.mergedCount ?? 0,
        intentScore,
        confidence,
        reasonsJson: fallback.reasons,
        buyerSignalsJson: extractBuyerSignals(bp.openAnswer),
        bestFirstProduct: bestProduct,
        bestProductReason: fallback.best_product_reason,
        flagsJson: flags,
        route: bp.deleted ? "launch_updates" : routing.route,
        routeReason: bp.deleted ? "Anonymized per DPDP deletion request." : routing.routeReason,
        needsHumanReview: bp.deleted ? false : routing.needsHumanReview,
        emailConsent: bp.deleted ? false : emailConsent,
        doubleOptInConfirmed: bp.deleted ? false : (bp.doubleOptIn ?? emailConsent),
        whatsappOptIn: bp.deleted ? false : (bp.whatsappOptIn ?? false),
        marketingPaused: bp.deleted || bp.unsubscribed || routing.pauseMarketing,
        pauseReason: bp.deleted ? "DPDP deleted" : bp.unsubscribed ? "STOP / band karo received" : routing.pauseMarketing ? routing.routeReason : null,
        unsubscribedAt: bp.unsubscribed ? new Date(createdAt.getTime() + 86400000) : null,
        deletedAt: bp.deleted ? new Date(createdAt.getTime() + 2 * 86400000) : null,
        journeyStage: bp.journeyStage ?? "quiz_done",
        simulatedDay: bp.journeyStage === "reorder" ? 26 : bp.journeyStage === "week_1" ? 7 : bp.journeyStage === "night_2" ? 2 : bp.journeyStage === "launch_day" ? 1 : 0,
        servingsRemaining: bp.orderOutOfStock ? 3 : bp.journeyStage === "reorder" ? 4 : bp.journeyStage === "week_1" ? 23 : 28,
        orderOutOfStock: bp.orderOutOfStock ?? false,
        becameBuyer: bp.becameBuyer ?? false,
        boughtAt: bp.becameBuyer ? new Date(createdAt.getTime() + 3 * 86400000) : null,
        emailOpenedAt: i % 3 !== 0 && !bp.deleted && !bp.isSpam ? new Date(createdAt.getTime() + 5400000) : null,
        aiPending: bp.aiPending ?? false,
        aiMode: "rule_fallback",
        promptVersion: "intent-v3",
        isSeed: true,
        isSpam: bp.isSpam ?? false,
        createdAt,
        updatedAt: createdAt,
      })
      .onConflictDoNothing();

    if (!bp.deleted && !bp.isSpam) {
      seededLeadIds.push(leadId);
    }

    // Create sample message row for realistic dashboard approval queue & open tracking
    if (!bp.deleted && !bp.isSpam && i < 60) {
      const prod = PRODUCTS[bestProduct];
      const approvalStatus = i < 8
        ? "pending_approval"
        : routing.route === "distress_helpline" || routing.route === "safety_care"
          ? "pending_approval"
          : i % 4 === 0
            ? "edited_approved"
            : "approved";
      const body =
        routing.route === "distress_helpline"
          ? "We read your note and care about your wellbeing. Please reach out to Tele-MANAS (24×7, free) at 14416. We have stopped all product emails right away."
          : routing.route === "safety_care"
            ? "Soo Rich is evening confectionery, not medicine, and cannot diagnose or treat any condition. Please check with your doctor before trying new food products alongside health conditions, allergies, pregnancy, or medicines. We are holding off on any product push here — your wellbeing comes first."
            : `Hi ${bp.name.split(" ")[0]} — Soo Rich makes taste-first evening confectionery designed for the last hour of your day. For ${arch.name}, we think ${prod.name} fits best: ${prod.ritualLine}`;

      await db
        .insert(schema.messages)
        .values({
          id: uid("msg", i),
          leadId,
          channel: "email",
          kind:
            routing.route === "distress_helpline"
              ? "distress_helpline"
              : routing.route === "safety_care"
                ? "safety_care"
                : "result_email",
          subject:
            routing.route === "distress_helpline"
              ? "Thinking of you — support is here"
              : `Your Soo Rich archetype: ${arch.name}`,
          body,
          approvalStatus,
          deliveryStatus: approvalStatus === "pending_approval" ? "queued" : "preview_only",
          claimCheckPassed: true,
          claimCheckReason: "Grounded in Approved Claims Library; zero blocked terms.",
          openedAt: i % 3 !== 0 ? new Date(createdAt.getTime() + 7200000) : null,
          sentAt: approvalStatus === "pending_approval" ? null : new Date(createdAt.getTime() + 180000),
          isSeed: true,
          createdAt,
        })
        .onConflictDoNothing();
    }

    // Seed an audit entry for the first 30 leads + DPDP log for deleted lead
    if (i < 28) {
      await db
        .insert(schema.auditLogs)
        .values({
          id: uid("aud", i),
          leadId,
          action: bp.deleted ? "dpdp_data_deleted" : bp.jsonRepaired ? "intent_read_json_repaired" : "intent_read",
          actor: bp.deleted ? "lead" : "ai",
          promptVersion: "intent-v3",
          inputSummary: bp.openAnswer.slice(0, 120),
          outputJson: {
            intent_score: intentScore,
            confidence,
            route: routing.route,
            flags,
            edge_tag: bp.edgeTag ?? null,
          },
          mode: "rule_fallback",
          costUsd: bp.aiPending ? 0 : 0.00042,
          tokensIn: 310,
          tokensOut: 145,
          latencyMs: 680 + (i % 5) * 110,
          approvedBy: i < 8 ? null : "Kanav",
          createdAt,
        })
        .onConflictDoNothing();
    }
  }

  // Seed 60 replies across all 7 touchpoints
  for (let i = 0; i < 60; i++) {
    const tpl = SEED_REPLY_TEMPLATES[i % SEED_REPLY_TEMPLATES.length];
    const leadId = seededLeadIds[(i * 2) % seededLeadIds.length];
    const createdAt = new Date(Date.now() - (i % 24) * 86400000 - (i % 6) * 3600000);
    await db
      .insert(schema.replies)
      .values({
        id: uid("rep", i),
        leadId,
        channel: i % 3 === 0 ? "email" : "whatsapp",
        text: tpl.text,
        language: detectLanguage(tpl.text),
        touchpoint: tpl.touchpoint,
        sentiment: tpl.sentiment,
        reorderLikelihood: tpl.reorderLikelihood,
        isStop: tpl.isStop ?? false,
        isDeliveryDelay: tpl.isDeliveryDelay ?? false,
        isComplaint: tpl.isComplaint ?? false,
        isSimpleQuestion: tpl.isSimpleQuestion ?? false,
        draftReply: tpl.isStop
          ? "Done — we have stopped all updates right away."
          : tpl.isDeliveryDelay
            ? "Sorry about the delay — we paused automated reminders and escalated your tracking to our Gurugram team right now."
            : tpl.sentiment === "positive"
              ? "Thank you for sharing that! The easiest habit to repeat is the one you actually look forward to tasting."
              : "Thanks for telling us honestly — a person on our Gurugram team is reading this and will reply shortly.",
        draftStatus: i < 10 ? "pending" : "approved",
        aiReason: `Matched touchpoint "${tpl.touchpoint}" and ${tpl.sentiment} tone from reply phrasing.`,
        promptVersion: "reply-v1",
        aiMode: "rule_fallback",
        isSeed: true,
        createdAt,
      })
      .onConflictDoNothing();
  }

  // Seed 4-week daily AI spend history
  for (let d = 1; d < 14; d++) {
    const dt = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    await db
      .insert(schema.dailyAiSpend)
      .values({
        dayKey: dt,
        spentUsd: Number((0.02 + ((d * 13) % 18) * 0.01).toFixed(4)),
        calls: 12 + ((d * 7) % 34),
        fallbacks: d === 1 ? 3 : d % 5 === 0 ? 1 : 0,
      })
      .onConflictDoNothing();
  }

  // Seed Drift Report & System Config
  const drift = detectDrift(leadRowsForDriftPrev, leadRowsForDriftCurr);
  const learningTimeline = [
    { at: new Date(Date.now() - 25 * 86400000).toISOString(), loop: "Loop 3 · Prompt Eval", title: "intent-v1 benchmarked on 60 hand-labelled sign-ups", detail: "Agreement 71.7%, safety recall only 57.1% — missed Hinglish allergy & sleep med notes." },
    { at: new Date(Date.now() - 18 * 86400000).toISOString(), loop: "Loop 1 · Founder Feedback", title: "Founder edited 52% of drafts in Week 1", detail: "Top edit reason: stripping subtle efficacy words like 'calms your brain' and grounding in Approved Claims Library." },
    { at: new Date(Date.now() - 14 * 86400000).toISOString(), loop: "Loop 3 · Prompt Eval", title: "Promoted intent-v2 after Kanav approved", detail: "Added Hindi/Hinglish cues + safety precedence. Agreement rose 71.7% → 86.7%, safety recall 57.1% → 85.7%." },
    { at: new Date(Date.now() - 9 * 86400000).toISOString(), loop: "Loop 4 · Experiments", title: "Auto-paused Snoozer Variant B ('Cheeky alarm roast')", detail: "Opt-outs + complaints hit 18.8% (≥ 12% safety stop). Traffic shifted to Variant A." },
    { at: new Date(Date.now() - 6 * 86400000).toISOString(), loop: "Loop 2 · Truth Outcomes", title: "Suggested Founding threshold check after 28 demo buyers", detail: "Several 64–69 intent leads converted — queued as an Accept/Ignore suggestion for the founder." },
    { at: new Date(Date.now() - 4 * 86400000).toISOString(), loop: "Loop 3 · Prompt Eval", title: "Promoted intent-v3 (injection-hardened)", detail: "Agreement 93.3%, safety recall 100%, injection isolated inside <user_note>. One-click rollback to v2 remains available." },
    { at: new Date(Date.now() - 1 * 86400000).toISOString(), loop: "Drift Alarm", title: drift.hasDrift ? "Week-on-week drift detected" : "Monitoring Week 4 mix", detail: drift.alerts[0] ?? `Current mean ${drift.currMean} vs prior ${drift.prevMean}.` },
  ];

  const weeklyTrend = [
    { week: "Week 1", approvedWithoutEditPct: 48, agreementPct: 71.7, leads: 27, highIntentPct: 37 },
    { week: "Week 2", approvedWithoutEditPct: 61, agreementPct: 81.2, leads: 31, highIntentPct: 42 },
    { week: "Week 3", approvedWithoutEditPct: 73, agreementPct: 86.7, leads: 34, highIntentPct: 44 },
    { week: "Week 4", approvedWithoutEditPct: 82, agreementPct: 93.3, leads: 28, highIntentPct: 50 },
  ];

  const configRows: Array<{ key: string; valueJson: Record<string, unknown> }> = [
    {
      key: "thresholds",
      valueJson: {
        foundingMinScore: 70,
        nurtureMinScore: 40,
        confidenceMin: 0.6,
        history: [
          { at: new Date(Date.now() - 28 * 86400000).toISOString(), foundingMinScore: 70, nurtureMinScore: 40, by: "Initial rules" },
        ],
      },
    },
    { key: "stock_state", valueJson: { "chocolate-fudge": true, "hazelnut-premix": true, "evening-mint": true } },
    { key: "quiz_stats", valueJson: { completions: 148 } },
    { key: "learning_timeline", valueJson: { items: learningTimeline } },
    { key: "weekly_trend", valueJson: { items: weeklyTrend } },
    { key: "drift_snapshot", valueJson: drift as unknown as Record<string, unknown> },
    { key: "rule_eval_snapshot", valueJson: ruleEval as unknown as Record<string, unknown> },
  ];

  for (const row of configRows) {
    await db.insert(schema.systemConfig).values(row).onConflictDoNothing();
  }

  // Initial welcome events
  await db.insert(schema.events).values([
    { eventType: "system_seeded", actor: "system", summary: "Loaded 120 clearly marked fake seed leads, 60 replies, 60 labelled eval cases, and 4 weeks of learning history.", detailJson: { isSeed: true } },
    { eventType: "prompt_promoted", actor: "human", summary: "Simulated founder approved intent-v3 after eval jumped to 93.3% agreement and 100% safety recall.", promptVersion: "intent-v3", detailJson: {} },
    { eventType: "experiment_paused", actor: "rule", summary: "Auto-paused Snoozer Variant B after opt-out/complaint rate hit 18.8% (≥ 12% limit).", detailJson: { variantId: "exp-sn-b" } },
  ]);

  return { seeded: true, leadsCount: blueprints.length };
  });
}

if (require.main === module || process.argv[1]?.endsWith("seed.ts")) {
  runSeedIfEmpty(false)
    .then((res) => {
      console.log("Seed complete:", res);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
