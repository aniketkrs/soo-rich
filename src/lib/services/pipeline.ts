import {chosen,modelLabel,selection,dailyCap,usageDate} from "@/lib/ai/cloud";
import crypto from "node:crypto";
import { and, desc, eq, gte, lte, isNull, or, sql } from "drizzle-orm";
import { ensureDbReady, getDbBackend, schema, usesTemporaryStorage } from "@/db";
import { founderGate } from "@/lib/founder-auth";
import { runSeedIfEmpty } from "@/db/seed";
import {
  ARCHETYPES, APPROVED_CLAIMS_LIBRARY,
  PRODUCTS,
  type ArchetypeId,
  type ProductId,
  type TouchpointId,
} from "@/lib/domain/catalog";
import {
  DEFAULT_THRESHOLDS, SAFETY_FLAGS, detectSafetyAndSpecialFlags, checkClaimsByRules, isInSleepWindow,
  checkWhatsApp24hWindow,
  detectLanguage,
  getNight2ReminderTime,
  inspectInputShape,
  isDisposableEmail,
  normalizeEmail,
  normalizePhone,
  routeLead,
  scoreQuiz,
  validatePhone,
  type FlagCode,
  type ThresholdConfig,
} from "@/lib/domain/rules";
import {
  computeBanditAllocation,
  cosineSimilarity,
  detectDrift,
  localDeterministicEmbed,
  suggestThresholds,
} from "@/lib/domain/learning";
import {
  analyzeReply,
  draftPersonalMessage, buildSafeTemplateMessage,
  generateDigestNarrative,
  runIntentRead, runTwoStageClaimCheck,
} from "@/lib/ai/engine";
import { embedTextIfLive, getActiveAiProviderLabel, isLiveAiAvailable } from "@/lib/ai/sdk-adapter";
import { realEmailOn, sendEmail } from "@/lib/email/local";
import { describeLead, describeLeads, funnelOf, isTestLead, recentDeliveries } from "@/lib/services/lead-view";
import { isBlocked } from "@/lib/ui/stage";
import { activePrivateDemo, grantDemoResult, publicScorecardLimit, verifiedDemoInvite } from "@/lib/services/private-mail-demo";
import { submissionAbuseSignals } from "@/lib/domain/submission-abuse";
import { buildClickToChatUrl, getWhatsAppConfig, sendWhatsAppMessage } from "@/lib/whatsapp";
import { sendFounderAlert } from "@/lib/alerts";
import { getAppBaseUrl } from "@/lib/utils";
import type { z } from "zod";
import type { LeadSubmitSchema } from "@/lib/domain/schemas";

const runtime = globalThis as typeof globalThis & { sooSeed?: ReturnType<typeof runSeedIfEmpty> };
async function dbWithSeed() {
  const db = await ensureDbReady();
  if (getDbBackend() === "sheets") await runSeedIfEmpty(false);
  else await (runtime.sooSeed ??= runSeedIfEmpty(false).catch(e=>{delete runtime.sooSeed;throw e}));
  return db;
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

const todayKey=usageDate;
export const getDailyAiBudgetUsd=dailyCap;
async function allowedFor(id:string,seed:boolean){
  if(seed)return chosen();
  const db=await dbWithSeed();
  const [entry]=await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key,"consent_"+id));
  return (entry?.valueJson.providers as string[]|undefined)??[];
}

export async function getSystemThresholds(): Promise<ThresholdConfig & { history: Array<Record<string, unknown>> }> {
  const db = await dbWithSeed();
  const [row] = await db
    .select()
    .from(schema.systemConfig)
    .where(eq(schema.systemConfig.key, "thresholds"))
    .limit(1);
  const v = (row?.valueJson ?? {}) as Partial<ThresholdConfig> & { history?: Array<Record<string, unknown>> };
  return {
    foundingMinScore: typeof v.foundingMinScore === "number" ? v.foundingMinScore : DEFAULT_THRESHOLDS.foundingMinScore,
    nurtureMinScore: typeof v.nurtureMinScore === "number" ? v.nurtureMinScore : DEFAULT_THRESHOLDS.nurtureMinScore,
    confidenceMin: typeof v.confidenceMin === "number" ? v.confidenceMin : DEFAULT_THRESHOLDS.confidenceMin,
    history: v.history ?? [],
  };
}

/** Counts one finished quiz. The caller holds the write lease. */
export async function countQuizCompletion() {
  const db = await dbWithSeed();
  await db
    .update(schema.systemConfig)
    .set({ valueJson: sql`jsonb_build_object('completions',(value_json->>'completions')::int+1)` })
    .where(eq(schema.systemConfig.key, "quiz_stats"));
}

export async function getStockState(): Promise<Record<string, boolean>> {
  const db = await dbWithSeed();
  const [row] = await db
    .select()
    .from(schema.systemConfig)
    .where(eq(schema.systemConfig.key, "stock_state"))
    .limit(1);
  const v = (row?.valueJson ?? {}) as Record<string, boolean>;
  return {
    "chocolate-fudge": v["chocolate-fudge"] ?? true,
    "hazelnut-premix": v["hazelnut-premix"] ?? true,
    "evening-mint": v["evening-mint"] ?? true,
  };
}

export async function checkAiBudget(): Promise<{ underBudget: boolean; spentUsd: number; capUsd: number }> {
  const db = await dbWithSeed();
  const capUsd = getDailyAiBudgetUsd();
  const [row] = await db
    .select()
    .from(schema.dailyAiSpend)
    .where(eq(schema.dailyAiSpend.dayKey, todayKey()))
    .limit(1);
  const spentUsd = row?.spentUsd ?? 0;
  return { underBudget: spentUsd < capUsd, spentUsd, capUsd };
}

async function getActiveIntentPrompt(): Promise<{ version: string; systemPrompt: string }> {
  const db = await dbWithSeed();
  const [active] = await db
    .select()
    .from(schema.promptVersions)
    .where(and(eq(schema.promptVersions.task, "intent"), eq(schema.promptVersions.isActive, true)))
    .limit(1);
  if (active) return { version: active.version, systemPrompt: active.systemPrompt };
  return { version: "intent-v3", systemPrompt: "" };
}

async function findSimilarFeedbackExamples(queryText: string, archetype: string, limit = 3) {
  const db = await dbWithSeed();
  const rows = await db
    .select()
    .from(schema.feedbackExamples)
    .where(or(eq(schema.feedbackExamples.feedbackType, "approved"), eq(schema.feedbackExamples.feedbackType, "edited_approved")));
  if (rows.length === 0) return [];
  const liveVec = await embedTextIfLive(`${archetype} ${queryText}`);
  const qVec = liveVec ?? localDeterministicEmbed(`${archetype} ${queryText}`);
  return rows
    .map((r) => {
      const vec = r.embeddingJson?.length === qVec.length ? r.embeddingJson : localDeterministicEmbed(`${r.archetype} ${r.inputContext}`);
      const archBoost = r.archetype === archetype ? 0.08 : 0;
      return { row: r, score: cosineSimilarity(qVec, vec) + archBoost };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => ({
      approvedMessage:x.row.id.startsWith("fb_msg_")?x.row.approvedMessage.split("\n").filter(line=>APPROVED_CLAIMS_LIBRARY.some(c=>c.text===line)||Object.values(PRODUCTS).some(p=>p.ritualLine===line)).join(" ")||"Use the approved template.":x.row.approvedMessage,
      reason:x.row.id.startsWith("fb_msg_")?x.row.feedbackType:x.row.reason,
      archetype: x.row.archetype,
      score: Number(x.score.toFixed(3)),
    }));
}

export async function processLeadSubmission(
  input: z.infer<typeof LeadSubmitSchema>,
  meta: { ip?: string; origin?: string; onSaved?: (publicToken: string) => Promise<void> | void }
) {
  const db = await dbWithSeed();
  const origin = getAppBaseUrl(meta.origin).replace(/\/$/, "");
  const cleanEmail = normalizeEmail(input.email);
  const phoneCheck = validatePhone(input.phone);
  const cleanPhone = phoneCheck.valid ? phoneCheck.normalized : null;
  const extraFlags: FlagCode[] = [];

  // Explicit honeypot/API field, monotonic short duration, and server-side burst.
  // The old wall-clock comparison incorrectly blocked clients whose clocks ran fast.
  if (isDisposableEmail(cleanEmail)) extraFlags.push("disposable_email");
  if (input.phone && input.phone.trim() && !phoneCheck.valid) extraFlags.push("fake_phone");
  const serverNow=new Date(),oneMinAgo=new Date(serverNow.getTime()-60_000);
  const recentBurst=await db.select({id:schema.leads.id}).from(schema.leads)
    .where(and(eq(schema.leads.isSeed,false),gte(schema.leads.createdAt,oneMinAgo),lte(schema.leads.createdAt,serverNow)));
  const antiAbuse=submissionAbuseSignals(input,recentBurst.length);
  if(antiAbuse.botBurst)extraFlags.push("bot_burst");

  // Rules: Quiz scoring (never asks concern twice!)
  const quiz = scoreQuiz(input.quizAnswers);
  const language = detectLanguage(input.openAnswer);
  const shape = inspectInputShape(input.openAnswer);
  const thresholds = await getSystemThresholds();
  const budget = await checkAiBudget();
  const activePrompt = await getActiveIntentPrompt();

  // AI (or fallback): Intent read
  const sensitive=detectSafetyAndSpecialFlags(input.openAnswer).flags.some(f=>SAFETY_FLAGS.has(f)||f==="abusive_text");
  const allowed=sensitive||extraFlags.length?[]:chosen().filter(p=>input.cloudConsent?.includes(p));
  const intentRes = await runIntentRead({allowed,
    note: input.openAnswer,
    archetype: quiz.archetype,
    preferredFormat: quiz.preferredFormat,
    sleepScore: quiz.sleepScore,
    systemPrompt: activePrompt.systemPrompt || undefined,
    promptVersion: activePrompt.version,
    underBudget: budget.underBudget,
  });

  const allFlags = Array.from(new Set([...intentRes.intent.flags, ...extraFlags])) as FlagCode[];
  const isSpam =
    allFlags.includes("bot_burst") ||
    allFlags.includes("disposable_email") || allFlags.includes("fake_phone");

  if (intentRes.meta.jsonRepaired) allFlags.push("json_repaired");
  const storedIntent = isSpam ? 5 : intentRes.intent.intent_score;

  // Rules: Route decision
  const routing = routeLead({
    intentScore: storedIntent,
    confidence: intentRes.intent.confidence,
    flags: allFlags,
    optedIn: input.emailConsent,
    pincode: input.pincode,
    thresholds,
  });

  // Dedup / Merge by email or phone (keep latest answers + previous history!)
  const existingMatches = cleanPhone
    ? await db
        .select()
        .from(schema.leads)
        .where(
          and(
            isNull(schema.leads.deletedAt),
            or(eq(schema.leads.email, cleanEmail), eq(schema.leads.phone, cleanPhone))
          )
        )
        .limit(1)
    : await db
        .select()
        .from(schema.leads)
        .where(and(isNull(schema.leads.deletedAt), eq(schema.leads.email, cleanEmail)))
        .limit(1);

  const existing = existingMatches[0] ?? null;
  let leadId = makeId("lead");
  let publicToken = crypto.randomBytes(12).toString("base64url");
  let referralCode = `SR${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  let merged = false;

  if (existing && existing.marketingPaused && (existing.unsubscribedAt || existing.route==="safety_care" || existing.route==="distress_helpline" || existing.pauseReason?.includes("escalated") || existing.pauseReason?.includes("Negative"))) {
    routing.pauseMarketing=true; routing.needsHumanReview=true;
    if (existing.route==="distress_helpline" || routing.route!=="distress_helpline" && routing.route!=="safety_care") {
      routing.route=existing.route as typeof routing.route;
      routing.routeReason=existing.pauseReason || existing.routeReason;
    }
    for(const flag of existing.flagsJson) if(!allFlags.includes(flag as FlagCode))allFlags.push(flag as FlagCode);
  }
  if (existing) {
    await db.update(schema.messages).set({approvalStatus:"paused",deliveryStatus:"skipped_stopped"}).where(and(eq(schema.messages.leadId,existing.id),eq(schema.messages.approvalStatus,"pending_approval")));
    merged = true;
    leadId = existing.id;
    publicToken = existing.publicToken;
    referralCode = existing.referralCode;
    const prevNotes = [
      ...(existing.previousNotesJson ?? []),
      ...(existing.openAnswer ? [{ text: existing.openAnswer, at: existing.updatedAt.toISOString() }] : []),
    ];

    await db
      .update(schema.leads)
      .set({
        name: input.name, email:cleanEmail,
        doubleOptInConfirmed: existing.email===cleanEmail && existing.doubleOptInConfirmed && input.emailConsent,
        phone: cleanPhone ?? existing.phone,
        city: input.city ?? existing.city,
        pincode: input.pincode ?? existing.pincode,
        bedtime: input.bedtime,
        language,
        quizAnswersJson: input.quizAnswers as Record<string, string>,
        sleepScore: quiz.sleepScore,
        primaryConcern: quiz.primaryConcern,
        archetype: quiz.archetype,
        archetypeDetail: intentRes.intent.archetype_detail,
        openAnswer: shape.truncatedText,
        previousNotesJson: prevNotes,
        mergedCount: existing.mergedCount + 1,
        intentScore: storedIntent,
        confidence: intentRes.intent.confidence,
        reasonsJson: intentRes.intent.reasons,
        buyerSignalsJson: intentRes.intent.buyer_signals,
        bestFirstProduct: intentRes.intent.best_first_product,
        bestProductReason: intentRes.intent.best_product_reason,
        flagsJson: allFlags,
        route: routing.route,
        routeReason: routing.routeReason,
        needsHumanReview: routing.needsHumanReview,
        emailConsent: input.emailConsent,
        whatsappOptIn: input.whatsappOptIn,
        marketingPaused: routing.pauseMarketing || Boolean(existing.unsubscribedAt),
        pauseReason: routing.pauseMarketing ? routing.routeReason : existing.pauseReason,
        aiPending: intentRes.meta.aiPending,
        aiMode: intentRes.meta.mode,
        promptVersion: activePrompt.version,
        isSpam,
        updatedAt: new Date(),
      })
      .where(eq(schema.leads.id, leadId));
  } else {
    // Credit referrer if valid code
    let referredByLeadId: string | null = null;
    if (input.referredByCode && !isSpam && routing.route!=="blocked_abuse") {
      const [refLead] = await db
        .select()
        .from(schema.leads)
        .where(eq(schema.leads.referralCode, input.referredByCode.trim().toUpperCase()))
        .limit(1);
      if (refLead && !refLead.deletedAt && !refLead.isSpam) {
        referredByLeadId = refLead.id;
        await db
          .update(schema.leads)
          .set({ referralCount: refLead.referralCount + 1, updatedAt: new Date() })
          .where(eq(schema.leads.id, refLead.id));
        await db.insert(schema.events).values({
          leadId: refLead.id,
          eventType: "referral_credited",
          actor: "rule",
          summary: "A friend joined. You moved up five places.",
          detailJson: {},
        });
      }
    }

    const totalRow = await db.select({ c: sql<number>`count(*)::int` }).from(schema.leads);
    const totalNow = Number(totalRow[0]?.c ?? 120);

    await db.insert(schema.leads).values({
      id: leadId,
      publicToken,
      referralCode,
      referredByLeadId,
      referralCount: 0,
      baseWaitlistPosition: Math.max(12, totalNow + (intentRes.intent.intent_score >= thresholds.foundingMinScore ? -35 : 0)),
      name: input.name,
      email: cleanEmail,
      phone: cleanPhone,
      city: input.city ?? null,
      pincode: input.pincode ?? null,
      bedtime: input.bedtime,
      language,
      quizAnswersJson: input.quizAnswers as Record<string, string>,
      sleepScore: quiz.sleepScore,
      primaryConcern: quiz.primaryConcern,
      archetype: quiz.archetype,
      archetypeDetail: intentRes.intent.archetype_detail,
      openAnswer: shape.truncatedText,
      intentScore: storedIntent,
      confidence: intentRes.intent.confidence,
      reasonsJson: intentRes.intent.reasons,
      buyerSignalsJson: intentRes.intent.buyer_signals,
      bestFirstProduct: intentRes.intent.best_first_product,
      bestProductReason: intentRes.intent.best_product_reason,
      flagsJson: allFlags,
      route: routing.route,
      routeReason: routing.routeReason,
      needsHumanReview: routing.needsHumanReview,
      emailConsent: input.emailConsent,
      doubleOptInConfirmed: false,
      whatsappOptIn: input.whatsappOptIn,
      marketingPaused: routing.pauseMarketing,
      pauseReason: routing.pauseMarketing ? routing.routeReason : null,
      aiPending: intentRes.meta.aiPending,
      aiMode: intentRes.meta.mode,
      promptVersion: activePrompt.version,
      isSeed: false,
      isSpam,
    });
  }

  const permission={key:"consent_"+leadId,valueJson:{providers:allowed}};
  await db.insert(schema.systemConfig).values(permission).onConflictDoUpdate({target:schema.systemConfig.key,set:{valueJson:permission.valueJson}});
  // Log audit entry for intent decision
  await db.insert(schema.auditLogs).values({
    id: makeId("aud"),
    leadId,
    action: intentRes.meta.jsonRepaired ? "intent_read_json_repaired" : "intent_read",
    actor: intentRes.meta.mode === "live_llm" ? "ai" : "rule",
    promptVersion: activePrompt.version,
    inputSummary: input.openAnswer,
    outputJson: {...intentRes.intent,provider:intentRes.meta.provider??"rules",
      intent_score: intentRes.intent.intent_score,
      confidence: intentRes.intent.confidence,
      flags: allFlags,
      antiAbuseReasons: antiAbuse.reasons, // fixed labels only, no trap text or timestamps
      route: routing.route,
      reasons: intentRes.intent.reasons,
    },
    mode: intentRes.meta.mode,
    costUsd: intentRes.meta.costUsd,
    tokensIn: intentRes.meta.tokensIn,
    tokensOut: intentRes.meta.tokensOut,
    latencyMs: intentRes.meta.latencyMs,
  });

  // Both immediate drafts intentionally use deterministic templates (underBudget=false).
  // Do not delay the requested result or transmit the note to an optional embedding provider.
  const similarExamples: Array<{ approvedMessage: string; reason: string }> = [];

  // Without the private invite, a bounded public send carries no typed text at all.
  const invite = verifiedDemoInvite(input.demoInvite);
  const mailDemo = invite ?? (publicScorecardLimit() > 0 ? activePrivateDemo() : null);
  const publicSend = !invite && mailDemo !== null;

  // Draft welcome / result message (claims-locked!)
  const draft = await draftPersonalMessage({
    name: publicSend ? "" : input.name,
    archetype: quiz.archetype,
    product: intentRes.intent.best_first_product,
    note: publicSend ? "" : shape.truncatedText,
    route: routing.route,
    language,
    similarExamples,
    underBudget: false,
    sleepScore: quiz.sleepScore,
    followUpQuestion: intentRes.followUpQuestion,
    kind:
      routing.route === "distress_helpline"
        ? "distress_helpline"
        : routing.route === "safety_care"
          ? "safety_care"
          : "result_email",
  });

  // Send requested result email immediately (unless abusive/spam!); marketing waits for founder approval!
  const unsubUrl = `${origin}/unsubscribe/${publicToken}`;
  const confirmUrl = `${origin}/confirm/${publicToken}`;
  const journeyUrl = `${origin}/result/${publicToken}`;
  const waUrl = cleanPhone && input.whatsappOptIn ? buildClickToChatUrl(cleanPhone, draft.whatsappText) : null;

  let deliverResult: (() => Promise<void>) | null = null;
  if (!existing?.unsubscribedAt && !allFlags.includes("stop_request") && routing.route !== "blocked_abuse" && routing.route !== "blocked_spam") {
    // Grants are computed server-side, never copied from user input to the Sheet or email.
    let demoActivationId:string|undefined;
    if(mailDemo&&input.emailConsent){
      const [savedLead]=await db.select().from(schema.leads).where(eq(schema.leads.id,leadId)).limit(1);
      if(savedLead&&await grantDemoResult(mailDemo,savedLead,meta.ip||"unknown",{source:invite?"invite":"public"}))demoActivationId=mailDemo.id;
    }
    const resultMessageId = makeId("msg");
    // Runs last, so everything about this signup is durable before the provider is contacted.
    deliverResult = async () => {
      const emailRes = input.emailConsent
        ? await sendEmail({
            demoActivationId,
            journeyUrl,
            to: cleanEmail,
            subject: draft.subject,
            text: `${draft.body}\n\nYour sleep journey & shareable card: ${journeyUrl}${routing.pauseMarketing?"":`\nConfirm email updates (double opt-in): ${confirmUrl}`}\nUnsubscribe anytime: ${unsubUrl}`,
            unsubscribeUrl: unsubUrl,
            confirmUrl: routing.pauseMarketing?undefined:confirmUrl,
            onReserved: () => meta.onSaved?.(publicToken),
          })
        : { deliveryStatus: "preview_only" as const, note: "Email consent not checked — preview saved only.", providerMessageId: undefined };
      await db.update(schema.messages).set({
        deliveryStatus: emailRes.deliveryStatus,
        providerMessageId: emailRes.providerMessageId ?? null,
        deliveryNote: emailRes.note,
        sentAt: emailRes.deliveryStatus === "sent" ? new Date() : null,
      }).where(eq(schema.messages.id, resultMessageId));
    };

    await db.insert(schema.messages).values({
      id: resultMessageId,
      leadId,
      channel: "email",
      kind:
        routing.route === "distress_helpline"
          ? "distress_helpline"
          : routing.route === "safety_care"
            ? "safety_care"
            : "result_email",
      subject: draft.subject,
      body: draft.body,
      whatsappUrl: waUrl,
      whatsappMode: "approved_template_only",
      approvalStatus: "auto_sent",
      deliveryStatus: "sending",
      deliveryNote: "Sending now.",
      claimCheckPassed: draft.claimCheck.passed,
      claimCheckReason: draft.claimCheck.passed
        ? `Passed ${draft.claimCheck.stage} check — grounded in Approved Claims Library.`
        : `Blocked claim: ${draft.claimCheck.violations.map((v) => v.reason).join(", ")}`,
      promptVersion: draft.meta.promptVersion,
      isSeed: false,
    });

    // Queue a marketing follow-up draft for founder approval (for eligible routes only!)
    if (input.emailConsent && !routing.pauseMarketing && (routing.route === "founding_tester" || routing.route === "archetype_nurture")) {
      const mktDraft = await draftPersonalMessage({
        name: input.name,
        archetype: quiz.archetype,
        product: intentRes.intent.best_first_product,
        note: shape.truncatedText,
        route: routing.route,
        language,
        similarExamples,
        underBudget: false, // instant draft from library for founder approval
        kind: "launch_day",
      });
      await db.insert(schema.messages).values({
        id: makeId("msg"),
        leadId,
        channel: "email",
        kind: "launch_day",
        subject: mktDraft.subject,
        body: mktDraft.body,
        whatsappUrl: null,
        whatsappMode: checkWhatsApp24hWindow(null).mode,
        approvalStatus: "pending_approval",
        deliveryStatus: "queued",
        deliveryNote: "Waiting for founder approval (marketing never auto-sends).",
        claimCheckPassed: mktDraft.claimCheck.passed,
        claimCheckReason: "Passed rules check; waiting for founder review.",
        promptVersion: mktDraft.meta.promptVersion,
        isSeed: false,
      });
    }
  }

  // Emit live real-time dashboard event!
  const archName = ARCHETYPES[quiz.archetype].name;
  const routeLabel =
    routing.route === "founding_tester"
      ? "Founding tester"
      : routing.route.replaceAll("_", " ");
  await db.insert(schema.events).values([
    {
      leadId,
      eventType: merged ? "lead_merged" : "lead_created",
      actor: intentRes.meta.mode==="live_llm"?"ai":"rule",
      promptVersion: activePrompt.version,
      summary: `${input.name} ${merged ? "returned (merged)" : "just joined"}. Intent ${storedIntent}. ${archName}. Route: ${routeLabel}.`,
      detailJson: { intentScore: storedIntent, route: routing.route, flags: allFlags, antiAbuseReasons: antiAbuse.reasons },
    },
    {
      leadId,
      eventType: "routing_applied",
      actor: "rule",
      summary: routing.routeReason,
      detailJson: { route: routing.route, thresholds },
    },
  ]);

  // Instant founder alert for high-intent or distress leads!
  if (routing.route === "founding_tester" || routing.route === "distress_helpline" || routing.route === "safety_care") {
    const alertRes = await sendFounderAlert({
      title:
        routing.route === "distress_helpline"
          ? `URGENT care alert: ${input.name}`
          : routing.route === "safety_care"
            ? `Safety review needed: ${input.name}`
            : `High-intent lead: ${input.name} (${intentRes.intent.intent_score})`,
      summary: `${archName} · ${intentRes.intent.reasons[0] ?? ""} · Route: ${routeLabel}`,
      dashboardUrl: `${origin}/dashboard`,
      severity:
        routing.route === "distress_helpline"
          ? "distress"
          : routing.route === "safety_care"
            ? "safety"
            : "high_intent",
    });
    await db.insert(schema.events).values({
      leadId,
      eventType: routing.route === "distress_helpline" ? "distress_alert" : "high_intent_alert",
      actor: "system",
      summary: `Founder alert logged (${alertRes.note}).`,
      detailJson: alertRes as unknown as Record<string, unknown>,
    });
  }

  await deliverResult?.();

  return {
    id: leadId,
    publicToken,
    merged,
    intent: intentRes.intent,
    routing,
  };
}

export async function getLeadFullByToken(token: string) {
  const db = await dbWithSeed();
  const [lead] = await db
    .select()
    .from(schema.leads)
    .where(eq(schema.leads.publicToken, token))
    .limit(1);
  if (!lead) return null;

  const msgs = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.leadId, lead.id))
    .orderBy(desc(schema.messages.createdAt));

  const reps = await db
    .select()
    .from(schema.replies)
    .where(eq(schema.replies.leadId, lead.id))
    .orderBy(desc(schema.replies.createdAt));

  const evs = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.leadId, lead.id))
    .orderBy(desc(schema.events.createdAt));

  const audit=await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.leadId,lead.id)).orderBy(desc(schema.auditLogs.createdAt));
  const stockState = await getStockState();
  const shape = inspectInputShape(lead.openAnswer);
  const waitlistPosition = Math.max(1, lead.baseWaitlistPosition - lead.referralCount * 5);

  const details = await describeLead(db, lead);
  return {
    lead: {
      ...details,
      isSeed: lead.isSeed,
      isSpam: lead.isSpam,
      resolvedAt: lead.resolvedAt?.toISOString() ?? null,
      id: lead.id,
      publicToken: lead.publicToken,
      referralCode: lead.referralCode,
      referralCount: lead.referralCount,
      waitlistPosition,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      city: lead.city,
      pincode: lead.pincode,
      bedtime: lead.bedtime,
      language: lead.language,
      sleepScore: lead.sleepScore,
      primaryConcern: lead.primaryConcern,
      archetype: lead.archetype as ArchetypeId,
      archetypeDetail: lead.archetypeDetail,
      openAnswer: lead.openAnswer,
      quizAnswers: lead.quizAnswersJson,
      mergedCount: lead.mergedCount,
      intentScore: lead.intentScore,
      confidence: lead.confidence,
      reasons: lead.reasonsJson,
      buyerSignals: lead.buyerSignalsJson,
      bestFirstProduct: lead.bestFirstProduct as ProductId,
      bestProductReason: lead.bestProductReason,
      flags: lead.flagsJson,
      route: lead.route,
      routeReason: lead.routeReason,
      needsHumanReview: lead.needsHumanReview,
      emailConsent: lead.emailConsent,
      doubleOptInConfirmed: lead.doubleOptInConfirmed,
      whatsappOptIn: lead.whatsappOptIn,
      marketingPaused: lead.marketingPaused,
      pauseReason: lead.pauseReason,
      unsubscribedAt: lead.unsubscribedAt?.toISOString() ?? null,
      deletedAt: lead.deletedAt?.toISOString() ?? null,
      journeyStage: lead.journeyStage,
      simulatedDay: lead.simulatedDay,
      servingsRemaining: lead.servingsRemaining,
      orderOutOfStock: lead.orderOutOfStock,
      becameBuyer: lead.becameBuyer,
      aiPending: lead.aiPending,
      aiMode: lead.aiMode,
      promptVersion: lead.promptVersion,
      followUpQuestion: shape.needsFollowUp ? shape.followUpQuestion : null,
      createdAt: lead.createdAt.toISOString(),
    },
    audit,
    messages: msgs.map((m) => ({
      ...m,
      openedAt: m.openedAt?.toISOString() ?? null,
      sentAt: m.sentAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
    })),
    replies: reps.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    events: evs.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    stockState,
    origin: getAppBaseUrl(),
  };
}

export async function fastForwardLead(params: {
  leadId: string;
  stage: "launch_day" | "night_2" | "week_1" | "reorder";
  outOfStock?: boolean;
  origin?: string;
}) {
  const db = await dbWithSeed();
  const [lead] = await db
    .select()
    .from(schema.leads)
    .where(eq(schema.leads.id, params.leadId))
    .limit(1);
  if (!lead) return { ok: false, error: "Lead not found" };
  if (lead.deletedAt) return { ok: false, error: "Lead data was deleted." };
  if (lead.marketingPaused || lead.unsubscribedAt || lead.isSpam || lead.needsHumanReview || lead.route==="city_waitlist")
    return {ok:false,error:"This journey is on hold. No reminder was prepared."};
  if(!lead.doubleOptInConfirmed || !lead.emailConsent)
    return {ok:false,error:"Confirm updates in the local email preview first."};
  if(params.stage!=="launch_day" && !lead.becameBuyer)
    return {ok:false,error:"Mark the first order with Mark as buyer first."};

  const stockState = await getStockState();
  const prodId = lead.bestFirstProduct as ProductId;
  const prod = PRODUCTS[prodId] ?? PRODUCTS["chocolate-fudge"];
  const isOut = Boolean(params.outOfStock || stockState[prodId] === false || lead.orderOutOfStock);

  const reminder=getNight2ReminderTime(lead.bedtime);
  const safeSlot=(hour:number,minute=0)=>isInSleepWindow(lead.bedtime,hour*60+minute)?reminder:hour+":"+(minute||"00")+" IST";
  const stageMeta = {
    launch_day: { day: 1, servings: prod.servings, scheduled: safeSlot(18) },
    night_2: { day: 2, servings: Math.max(0, prod.servings - 2), scheduled: getNight2ReminderTime(lead.bedtime) },
    week_1: { day: 7, servings: Math.max(0, prod.servings - 7), scheduled: safeSlot(19,30) },
    reorder: { day: prod.servings - 4, servings: 4, scheduled: safeSlot(19) },
  }[params.stage];

  const msgKind = params.stage === "reorder" && isOut ? "back_in_stock" : params.stage;
  const [prior]=await db.select().from(schema.messages).where(and(eq(schema.messages.leadId,lead.id),eq(schema.messages.kind,msgKind))).orderBy(desc(schema.messages.createdAt)).limit(1);
  if(lead.simulatedDay>=stageMeta.day)return {ok:false,error:"You’ve already reached this point."};
  if(params.stage==="launch_day" && prior && prior.approvalStatus!=="paused"){
    if(prior.approvalStatus==="rejected")return {ok:false,error:"Launch draft rejected."};
    await db.update(schema.leads).set({simulatedDay:1,journeyStage:"launch_day",servingsRemaining:prod.servings}).where(eq(schema.leads.id,lead.id));
    const summary="Launch day · "+prior.approvalStatus.replaceAll("_"," ");
    await db.insert(schema.events).values({leadId:lead.id,eventType:"fast_forward_launch_day",actor:"rule",summary});
    return {ok:true,summary};
  }
  let variant:typeof schema.experiments.$inferSelect|undefined;
  if(params.stage==="night_2"){
    const arms=await db.select().from(schema.experiments).where(eq(schema.experiments.archetype,lead.archetype)).orderBy(schema.experiments.id);
    const weights=computeBanditAllocation(lead.archetype as ArchetypeId,arms);
    let roll=Number.parseInt(lead.id.slice(-4),16)%100;
    variant=arms.find((v,i)=>(roll-=weights.variants[i].suggestedWeightPct)<0);
    if(variant?.isHoldout){
      await db.update(schema.experiments).set({sends:variant.sends+1}).where(eq(schema.experiments.id,variant.id));
      await db.update(schema.leads).set({simulatedDay:2,journeyStage:"night_2",experimentVariantId:variant.id,servingsRemaining:stageMeta.servings}).where(eq(schema.leads.id,lead.id));
      const summary="Night 2 · no reminder in the experiment holdout.";
      await db.insert(schema.events).values({leadId:lead.id,eventType:"holdout",actor:"rule",summary});
      return {ok:true,summary};
    }
  }
  const allowed=await allowedFor(lead.id,lead.isSeed);
  const examples=await findSimilarFeedbackExamples(lead.openAnswer,lead.archetype);
  const draft = await draftPersonalMessage({
    name: lead.name,
    archetype: lead.archetype as ArchetypeId,
    product: prodId,
    note: lead.openAnswer,
    route: lead.route,
    language: lead.language as "en" | "hinglish" | "hi",
    similarExamples: examples,allowed,
    underBudget:(await checkAiBudget()).underBudget,
    kind: msgKind,
    bedtime: lead.bedtime,
    servingsRemaining: stageMeta.servings,
  });

  const waRes=getDbBackend() !== "sheets" && lead.phone && lead.whatsappOptIn ? await sendWhatsAppMessage({phone:lead.phone,text:draft.whatsappText,lastInboundAt:lead.lastInboundWaAt}) : null;
  if(variant){
    const line=variant.variantKey==="A"?PRODUCTS[prodId].ritualLine:APPROVED_CLAIMS_LIBRARY.find(c=>c.id==="ritual-3")!.text;
    draft.body=line+"\n\n"+draft.body.replace(line,"").trim();
  }
  await db.insert(schema.auditLogs).values({id:makeId("aud"),leadId:lead.id,actor:draft.meta.mode==="live_llm"?"ai":"rule",action:"draft_"+msgKind,inputSummary:lead.openAnswer,promptVersion:draft.meta.promptVersion,mode:draft.meta.mode,outputJson:{body:draft.body,provider:draft.meta.provider??"rules",reason:"Approved library with "+examples.length+" examples retrieved",claimCheck:draft.claimCheck}});
  await db.insert(schema.messages).values({
    id: makeId("msg"),
    leadId: lead.id,
    channel: waRes && lead.whatsappOptIn ? "whatsapp" : "email",
    kind: msgKind,
    subject: draft.subject,
    body: draft.body,
    whatsappUrl: waRes?.whatsappUrl ?? null, experimentVariantId:variant?.id,
    whatsappMode: waRes?.whatsappMode ?? "approved_template_only",
    approvalStatus: "pending_approval",
    deliveryStatus:"queued",
    deliveryNote:"Pending founder approval · "+stageMeta.scheduled,
    claimCheckPassed: draft.claimCheck.passed,
    claimCheckReason: "Passed claims library check.",
    scheduledFor: stageMeta.scheduled, sentAt:null,
    isSeed: lead.isSeed,
  });

  await db
    .update(schema.leads)
    .set({
      journeyStage: params.stage,
      simulatedDay: stageMeta.day,experimentVariantId:variant?.id??lead.experimentVariantId,
      servingsRemaining: stageMeta.servings,
      updatedAt: new Date(),
    })
    .where(eq(schema.leads.id, lead.id));

  const summary =
    params.stage === "reorder" && isOut
      ? `Fast-forwarded to Reorder: ${prod.name} is out of stock, so no reorder push went out — offered back-in-stock note instead.`
      : params.stage === "night_2"
        ? `Fast-forwarded to Night 2: draft waiting for founder approval for ${stageMeta.scheduled} (45 min before ${lead.bedtime} bedtime, never after).`
        : `Fast-forwarded ${lead.name} to ${params.stage.replaceAll("_", " ")} (Day ${stageMeta.day}) — draft waiting for approval.`;

  await db.insert(schema.events).values({
    leadId: lead.id,
    eventType:"fast_forward_"+params.stage,
    actor: "rule",
    summary:summary+" · "+examples.length+" similar examples · "+(variant?.label||"standard draft"),promptVersion:draft.meta.promptVersion,
    detailJson: { stage: params.stage, day: stageMeta.day, outOfStock: isOut },
  });

  return { ok: true, summary, stage: params.stage, day: stageMeta.day };
}

export async function processLeadReply(params: {
  leadId: string;
  text: string;
  channel?: "whatsapp" | "email";
}) {
  const db = await dbWithSeed();
  const [lead] = await db
    .select()
    .from(schema.leads)
    .where(eq(schema.leads.id, params.leadId))
    .limit(1);
  if (!lead) return { ok: false, error: "Lead not found" };

  const budget = await checkAiBudget();
  const flags=detectSafetyAndSpecialFlags(params.text).flags;
  const safety=flags.some(f=>SAFETY_FLAGS.has(f)),abuse=flags.includes("abusive_text");
  const analysis = await analyzeReply({text:params.text,allowed:await allowedFor(lead.id,lead.isSeed),underBudget:budget.underBudget && !safety && !abuse});
  if(safety || abuse){
    const route=flags.includes("self_harm_distress")?"distress_helpline":abuse?"blocked_abuse":"safety_care";
    analysis.draftReply=abuse?"":route==="distress_helpline"?"You deserve support. Tele-MANAS is available on 14416 in India.":"Thank you for telling us. Please check with your doctor first.";
    await db.update(schema.leads).set({marketingPaused:true,needsHumanReview:true,route,routeReason:"Reply flagged for review",resolvedAt:null,flagsJson:Array.from(new Set([...lead.flagsJson,...flags]))}).where(eq(schema.leads.id,lead.id));
    await db.insert(schema.events).values({leadId:lead.id,actor:"rule",eventType:"distress_alert",summary:"New reply needs care. Marketing paused."});
  }
  if(lead.experimentVariantId && !lead.unsubscribedAt && !lead.marketingPaused){
    const used=/^I used it on Night 2/i.test(params.text);
    const previous=await db.select().from(schema.replies).where(eq(schema.replies.leadId,lead.id));
    const fields=analysis.isStop?{optOuts:sql.raw("opt_outs + 1")}:analysis.isComplaint?{complaints:sql.raw("complaints + 1")}:used&&!previous.some(r=>/^I used it on Night 2/i.test(r.text))?{conversions:sql.raw("conversions + 1")}:null;
    if(fields)await db.update(schema.experiments).set(fields).where(eq(schema.experiments.id,lead.experimentVariantId));
  }

  const replyId = makeId("rep");
  await db.insert(schema.replies).values({
    id: replyId,
    leadId: lead.id,
    channel: params.channel ?? "whatsapp",
    text: params.text,
    language: analysis.language,
    touchpoint: analysis.touchpoint,
    sentiment: analysis.sentiment,
    reorderLikelihood: analysis.reorderLikelihood,
    isStop: analysis.isStop,
    isDeliveryDelay: analysis.isDeliveryDelay,
    isComplaint: analysis.isComplaint,
    isSimpleQuestion: analysis.isSimpleQuestion,
    draftReply: analysis.draftReply,
    draftStatus: "pending",
    aiReason: analysis.aiReason,
    promptVersion: analysis.promptVersion,
    aiMode: analysis.mode,
    isSeed:lead.isSeed,
  });

  // Update 24h WhatsApp window + enforce STOP / negative complaint / delivery delay escalation!
  const pause = safety || abuse || analysis.isStop || analysis.isComplaint || analysis.isDeliveryDelay;
  await db
    .update(schema.leads)
    .set({
      lastInboundWaAt: params.channel === "email" ? lead.lastInboundWaAt : new Date(),
      unsubscribedAt: analysis.isStop ? new Date() : lead.unsubscribedAt,
      marketingPaused: pause ? true : lead.marketingPaused,
      pauseReason: analysis.isStop
        ? "STOP / band karo reply received"
        : analysis.isDeliveryDelay
          ? "Delivery delay escalated before next nudge"
          : analysis.isComplaint
            ? "Negative reply — paused until human closes ticket"
            : lead.pauseReason,
      resolvedAt:pause?null:lead.resolvedAt,
      needsHumanReview: safety || abuse || analysis.isComplaint || analysis.isDeliveryDelay ? true : lead.needsHumanReview,
      updatedAt: new Date(),
    })
    .where(eq(schema.leads.id, lead.id));

  if(pause)await db.update(schema.messages).set({approvalStatus:"paused",deliveryStatus:"skipped_stopped"}).where(and(eq(schema.messages.leadId,lead.id),eq(schema.messages.approvalStatus,"pending_approval")));
  if (analysis.isStop && !lead.unsubscribedAt && !abuse) {
    await db.insert(schema.messages).values({
      id: makeId("msg"),
      leadId: lead.id,
      channel: params.channel ?? "whatsapp",
      kind: "stop_confirm",
      subject: "Unsubscribed — all updates stopped",
      body: "Done — we have stopped all updates for you right away. No more messages unless you opt back in.",
      approvalStatus: "auto_sent",
      deliveryStatus: "preview_only",
      deliveryNote: "Confirmed once and halted all marketing immediately.",
      claimCheckPassed: true,
      claimCheckReason: "Standard STOP confirmation.",
      sentAt: new Date(),
    });
  }

  const summary = analysis.isStop
    ? `STOP command detected from ${lead.name} — marketing halted immediately & confirmed once.`
    : analysis.isDeliveryDelay
      ? `Delivery delay complaint from ${lead.name} — escalated before next nudge & marketing paused.`
      : `Reply tagged [${analysis.touchpoint} · ${analysis.sentiment} · reorder ${analysis.reorderLikelihood}%] from ${lead.name}.`;

  await db.insert(schema.events).values({
    leadId: lead.id,
    eventType: "reply_received",
    actor: analysis.mode==="live_llm"?"ai":"rule",
    promptVersion: analysis.promptVersion,
    summary,
    detailJson: { replyId, touchpoint: analysis.touchpoint, sentiment: analysis.sentiment },
  });

  await db.insert(schema.auditLogs).values({
    id: makeId("aud"),
    leadId: lead.id,
    action: "reply_tagged",
    actor: analysis.mode === "live_llm" ? "ai" : "rule",
    promptVersion: analysis.promptVersion,
    inputSummary: params.text,
    outputJson: {...analysis, touchpoint: analysis.touchpoint, sentiment: analysis.sentiment, reorderLikelihood: analysis.reorderLikelihood },
    mode: analysis.mode,
    costUsd: analysis.costUsd,
    tokensIn: analysis.tokensIn,
    tokensOut: analysis.tokensOut,
    latencyMs: analysis.latencyMs,
  });

  return { ok: true, replyId, analysis, summary };
}

export async function applyFounderMessageDecision(params: {
  messageId: string;
  decision: "approved" | "edited_approved" | "rejected";
  editedBody?: string;
  reason?: string;
  by?: string;
}) {
  const db = await dbWithSeed();
  const [msg] = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.id, params.messageId))
    .limit(1);
  if (!msg) return { ok: false, error: "Message not found" };

  const [lead] = await db
    .select()
    .from(schema.leads)
    .where(eq(schema.leads.id, msg.leadId))
    .limit(1);

  if(!lead || msg.approvalStatus!=="pending_approval") return {ok:false,error:"This message is no longer pending."};
  const finalBody=params.decision==="edited_approved" ? params.editedBody?.trim()||"" : msg.body;
  const reason=params.reason?.trim() || params.decision.replaceAll("_"," ");
  if(params.decision!=="rejected"){
    if(lead.marketingPaused || lead.unsubscribedAt || !lead.emailConsent || !lead.doubleOptInConfirmed)
      return {ok:false,error:"Marketing is paused or the second opt-in is missing. Open the result email preview to confirm."};
    // Compare trimmed lines: a draft line with a trailing space used to block its own unedited approval.
    const allowed=[...msg.body.split("\n"),...APPROVED_CLAIMS_LIBRARY.map(x=>x.text),...Object.values(PRODUCTS).map(x=>x.ritualLine)].map(x=>x.trim());
    if(!finalBody || !finalBody.split("\n").every(line=>!line.trim() || allowed.includes(line.trim())) || !checkClaimsByRules(finalBody).passed)
      return {ok:false,error:"Use only lines from the draft or the approved library under AI vs rules."};
    const checked=await runTwoStageClaimCheck({text:finalBody,allowed:await allowedFor(lead.id,lead.isSeed),underBudget:(await checkAiBudget()).underBudget});
    if(!checked.check.passed)return {ok:false,error:"The second claim check flagged this draft."};
  }
  await db.insert(schema.auditLogs).values({id:makeId("aud"),leadId:msg.leadId,action:"message_decision",actor:"human",approvedBy:params.by||"Local founder",inputSummary:msg.body,outputJson:{decision:params.decision,reason,finalBody},promptVersion:msg.promptVersion||"library"});


  await db
    .update(schema.messages)
    .set({
      approvalStatus: params.decision,
      editedFromBody: params.decision === "edited_approved" ? msg.body : msg.editedFromBody,
      body: finalBody,
      founderFeedbackReason: reason,
      deliveryNote: params.decision==="rejected"?"Rejected by founder":"Approved · local preview only",
      deliveryStatus: params.decision === "rejected" ? "skipped_stopped" : "preview_only",
      sentAt: params.decision === "rejected" ? null : new Date(),
    })
    .where(eq(schema.messages.id, msg.id));

  // Approved email drafts go out for real when Brevo is switched on. Seed (fake) people never get mail.
  if(params.decision!=="rejected" && msg.channel==="email" && !lead.isSeed){
    const base=getAppBaseUrl(),unsub=`${base}/unsubscribe/${lead.publicToken}`,journey=`${base}/result/${lead.publicToken}`;
    const sent=await sendEmail({to:lead.email,subject:msg.subject||"A note from Soo Rich",text:`${finalBody}\n\nYour sleep journey: ${journey}\nUnsubscribe anytime: ${unsub}`,unsubscribeUrl:unsub,journeyUrl:journey});
    await db.update(schema.messages).set({deliveryStatus:sent.deliveryStatus,deliveryNote:"Approved · "+sent.note,providerMessageId:sent.providerMessageId??null}).where(eq(schema.messages.id,msg.id));
  }
  if(msg.experimentVariantId && params.decision!=="rejected"){
    await db.update(schema.experiments).set({sends:sql.raw("sends + 1")}).where(eq(schema.experiments.id,msg.experimentVariantId));
  }
  // Save into Loop 1 searchable example memory!
  const contextText = `${lead?.archetype ?? "overthinker"} ${lead?.language ?? "en"} ${lead?.openAnswer ?? ""}`;
  const liveVec = await embedTextIfLive(contextText);
  await db.insert(schema.feedbackExamples).values({
    id: "fb_"+msg.id,
    archetype: lead?.archetype ?? "overthinker",
    language: lead?.language ?? "en",
    inputContext: contextText.slice(0, 260),
    approvedMessage: finalBody,
    originalMessage: params.decision === "edited_approved" ? msg.body : null,
    feedbackType: params.decision,
    reason: params.reason || (params.decision === "approved" ? "Approved without edits" : "Founder updated draft"),
    embeddingJson: liveVec ?? localDeterministicEmbed(contextText),
    embeddingMode: liveVec ? "ollama_embedding" : "local_deterministic",
  });

  await db.insert(schema.events).values({
    leadId: msg.leadId,
    eventType: "founder_message_feedback",
    actor: "human",
    summary: `${params.by ?? "Founder"} marked message "${params.decision.replaceAll("_", " ")}" — saved to Loop 1 example memory.`,
    detailJson: { messageId: msg.id, decision: params.decision, reason: params.reason ?? "" },
  });

  return { ok: true };
}

export async function deleteLeadDataDPDP(leadId: string) {
  const db = await dbWithSeed();
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, leadId)).limit(1);
  if (!lead) return { ok: false, error: "Lead not found" };

  await db.transaction(async tx=>{
    const messages=await tx.select().from(schema.messages).where(eq(schema.messages.leadId,leadId));
    for(const m of messages)await tx.delete(schema.feedbackExamples).where(eq(schema.feedbackExamples.id,"fb_"+m.id));
    for(const table of [schema.messages,schema.replies,schema.events,schema.auditLogs]) await tx.delete(table).where(eq(table.leadId,leadId));
    await tx.delete(schema.systemConfig).where(eq(schema.systemConfig.key,"last_digest"));
    await tx.delete(schema.systemConfig).where(eq(schema.systemConfig.key,"consent_"+leadId));
    await tx.delete(schema.systemConfig).where(eq(schema.systemConfig.key,"mail_demo_grant_"+leadId));
    await tx.update(schema.leads).set({referredByLeadId:null}).where(eq(schema.leads.referredByLeadId,leadId));
    await tx.delete(schema.leads).where(eq(schema.leads.id,leadId));
    await tx.insert(schema.auditLogs).values({id:makeId("aud"),action:"dpdp_data_deleted",actor:"lead",inputSummary:"Profile erased",outputJson:{deleted:true}});
  });
  return {ok:true};
}

export async function retryLeadAi(leadId: string) {
  const db = await dbWithSeed();
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, leadId)).limit(1);
  if (!lead) return { ok: false, error: "Lead not found" };
  const budget = await checkAiBudget();
  const prompt = await getActiveIntentPrompt();
  const res = await runIntentRead({allowed:await allowedFor(lead.id,lead.isSeed),
    note: lead.openAnswer,
    archetype: lead.archetype as ArchetypeId,
    preferredFormat: lead.bestFirstProduct as ProductId,
    sleepScore: lead.sleepScore,
    systemPrompt: prompt.systemPrompt || undefined,
    promptVersion: prompt.version,timeout:45000,
    underBudget: budget.underBudget,
  });
  const [current]=await db.select().from(schema.leads).where(eq(schema.leads.id,leadId));
  if(!current||current.openAnswer!==lead.openAnswer||current.updatedAt.getTime()!==lead.updatedAt.getTime())return {ok:false,error:"This profile changed."};
  await db.insert(schema.auditLogs).values({id:makeId("aud"),leadId,actor:res.meta.mode==="live_llm"?"ai":"rule",action:"intent_retry",inputSummary:lead.openAnswer,outputJson:{...res.intent,provider:res.meta.provider??"rules"},promptVersion:prompt.version,mode:res.meta.mode});
  if(res.meta.mode!=="live_llm" || current.marketingPaused || current.unsubscribedAt || current.isSpam)return {ok:false,error:"Local AI unavailable or review paused. The existing read is unchanged."};
  const th = await getSystemThresholds();
  const routing = routeLead({
    intentScore: res.intent.intent_score,
    confidence: res.intent.confidence,
    flags: res.intent.flags,
    optedIn: lead.emailConsent,
    pincode: lead.pincode,
    thresholds: th,
  });
  if(routing.pauseMarketing || (routing.route!==lead.route && current.simulatedDay===0)){
    await db.update(schema.messages).set({approvalStatus:"paused",deliveryStatus:"skipped_stopped"}).where(and(eq(schema.messages.leadId,leadId),eq(schema.messages.approvalStatus,"pending_approval")));
  }
  await db.update(schema.leads).set({
      intentScore:res.intent.intent_score,archetypeDetail:res.intent.archetype_detail,buyerSignalsJson:res.intent.buyer_signals,promptVersion:prompt.version,
      confidence: res.intent.confidence,
      reasonsJson: res.intent.reasons,
      flagsJson: res.intent.flags.filter((f) => f !== "ai_pending"),
      route: routing.route,
      routeReason: routing.routeReason,
      aiPending: false, needsHumanReview:routing.needsHumanReview,marketingPaused:routing.pauseMarketing,pauseReason:routing.pauseMarketing?routing.routeReason:null,
      aiMode: res.meta.mode,
      updatedAt: new Date(),
    })
    .where(eq(schema.leads.id, leadId));
  if(routing.route!==current.route){
    if(!routing.pauseMarketing && current.emailConsent && current.simulatedDay===0 &&
        (routing.route==="founding_tester" || routing.route==="archetype_nurture")){
      const next=buildSafeTemplateMessage({
        name:current.name, archetype:current.archetype as ArchetypeId, product:current.bestFirstProduct as ProductId,
        note:current.openAnswer,route:routing.route,kind:"launch_day"
      });
      const check=checkClaimsByRules(next.body);
      await db.insert(schema.messages).values({
        id:makeId("msg"),leadId,channel:"email",kind:"launch_day",subject:next.subject,body:next.body,
        approvalStatus:check.passed?"pending_approval":"blocked_claim",deliveryStatus:"queued",
        deliveryNote:"Updated route after retry. Founder review required.",claimCheckPassed:check.passed,
        isSeed:current.isSeed
      });
    }
    if(["distress_helpline","safety_care","founding_tester"].includes(routing.route)){
      await db.insert(schema.events).values({
        leadId,actor:"system",eventType:routing.route==="founding_tester"?"high_intent_alert":"safety_alert",
        summary:current.name+" · "+routing.route.replaceAll("_"," ")+" · "+routing.routeReason
      });
    }
  }
  await db.insert(schema.events).values({
    leadId,
    eventType: "ai_retry_done",
    actor: res.meta.mode === "live_llm" ? "ai" : "rule",
    summary: `Retried intent read (${res.meta.mode}): Intent ${res.intent.intent_score}.`,
    detailJson: {},
  });
  return { ok: true, mode: res.meta.mode };
}

export async function getLiveMetrics() {
  const db = await dbWithSeed();
  const allLeads = await db.select().from(schema.leads);
  const nonDeleted = allLeads.filter((l) => !l.deletedAt && !l.isSpam);
  // Quality numbers count real people only: no sample, test, blocked or deleted rows.
  const realPeople = nonDeleted.filter((l) => !l.isSeed && !isBlocked(l) && !isTestLead(l));
  const todayStart = new Date(todayKey() + "T00:00:00+05:30");

  const leadsToday = realPeople.filter((l) => l.createdAt >= todayStart).length;
  const current=await getSystemThresholds();
  const highIntentCount=realPeople.filter(l=>l.intentScore>=current.foundingMinScore).length;
  const highIntentPct = realPeople.length > 0 ? Math.round((highIntentCount / realPeople.length) * 100) : null;
  const emailsOpened = nonDeleted.filter((l) => Boolean(l.emailOpenedAt)).length;
  const totalReferrals = allLeads.reduce((a, l) => a + l.referralCount, 0);

  const pendingMsgs = await db
    .select({ id: schema.messages.id })
    .from(schema.messages)
    .where(eq(schema.messages.approvalStatus, "pending_approval")).orderBy(desc(schema.messages.createdAt));
  const openQueue = nonDeleted.filter((l) => l.needsHumanReview && !l.resolvedAt).length;
  const aiPendingCount = nonDeleted.filter((l) => l.aiPending).length;

  const [activePrompt] = await db
    .select()
    .from(schema.promptVersions)
    .where(and(eq(schema.promptVersions.task, "intent"), eq(schema.promptVersions.isActive, true)))
    .limit(1);

  const [spendRow] = await db
    .select()
    .from(schema.dailyAiSpend)
    .where(eq(schema.dailyAiSpend.dayKey, todayKey()))
    .limit(1);

  const [qsRow] = await db
    .select()
    .from(schema.systemConfig)
    .where(eq(schema.systemConfig.key, "quiz_stats"))
    .limit(1);

  const complaints = await db
    .select({ id: schema.replies.id })
    .from(schema.replies)
    .where(and(eq(schema.replies.isComplaint, true), eq(schema.replies.draftStatus, "pending")));

  const thresholds = await getSystemThresholds();
  const stockState = await getStockState();
  const spent = spendRow?.spentUsd ?? 0;
  const local=nonDeleted.filter(l=>!l.isSeed);
  const calls=Math.max(1,local.filter(l=>l.createdAt>=todayStart).length);
  const completionCount=Math.max(0,Number(qsRow?.valueJson.completions||148)-148);
  const localReplies=(await db.select().from(schema.replies)).filter(r=>!r.isSeed);
  const checkIns=new Map<string,boolean>();
  for(const r of localReplies)if(/^(I used it on Night 2|I skipped Night 2)/i.test(r.text)) checkIns.set(r.leadId,/^I used/i.test(r.text));
  const opens=local.filter(l=>l.emailOpenedAt).length;
  const localHigh=local.filter(l=>l.intentScore>=current.foundingMinScore).length;

  return {
    leadsToday,
    localStats:{leads:local.length,completions:completionCount,high:localHigh,opens,night2:[...checkIns.values()].filter(Boolean).length,checkIns:checkIns.size},
    totalLeads: allLeads.length,
    funnel: funnelOf(allLeads),
    realLeads: realPeople.length,
    seedLeads: allLeads.filter((l) => l.isSeed).length,
    highIntentPct,
    emailsOpened,
    totalReferrals,
    aiVsFounderAgreementPct: activePrompt?.evalAgreement ?? 93.3,
    pendingApprovals: pendingMsgs.length,
    openReviewQueue: openQueue,
    unreadComplaints: complaints.length,
    aiSpentTodayUsd: spent,
    aiDailyBudgetUsd: getDailyAiBudgetUsd(),
    costPerLeadUsd: Number((spent / calls).toFixed(5)),
    aiPendingCount,
    quizCompletions: Number((qsRow?.valueJson as { completions?: number } | undefined)?.completions ?? 148),
    thresholds: {
      foundingMinScore: thresholds.foundingMinScore,
      nurtureMinScore: thresholds.nurtureMinScore,
      confidenceMin: thresholds.confidenceMin,
    },
    stockState,
    dbBackend: getDbBackend(),
    temporaryStorage: usesTemporaryStorage(),
    founderSignIn: founderGate() === "password",
    liveAiConfigured: isLiveAiAvailable() || chosen().length>0,
    aiProvider:chosen().length?chosen().join(" + "):getActiveAiProviderLabel(),
    liveEmailConfigured: realEmailOn(),
    whatsappMode: getWhatsAppConfig().mode,
  };
}

export async function buildLearningPayload() {
  const db = await dbWithSeed();
  const allLeads = await db.select().from(schema.leads);
  const validLeads = allLeads.filter((l) => !l.deletedAt && !l.isSpam);

  const thresholds = await getSystemThresholds();
  const thresholdSuggestion = suggestThresholds(
    (validLeads.filter(l=>!l.isSeed&&l.becameBuyer).length>=5?validLeads.filter(l=>!l.isSeed):validLeads).map((l) => ({ intentScore: l.intentScore, becameBuyer: l.becameBuyer })),
    thresholds.foundingMinScore,
    thresholds.nurtureMinScore
  );

  const prompts = await db
    .select()
    .from(schema.promptVersions)
    .orderBy(schema.promptVersions.createdAt);

  const evalCountRow = await db.select({ c: sql<number>`count(*)::int` }).from(schema.evalCases);
  const evalCaseCount = Number(evalCountRow[0]?.c ?? 60);

  const expRows = await db.select().from(schema.experiments);
  const byArch = new Map<ArchetypeId, typeof expRows>();
  for (const e of expRows) {
    const k = e.archetype as ArchetypeId;
    byArch.set(k, [...(byArch.get(k) ?? []), e]);
  }
  const bandits = Array.from(byArch.entries()).map(([arch, rows]) =>
    computeBanditAllocation(
      arch,
      rows.map((r) => ({
        id: r.id,
        label: r.label,
        isHoldout: r.isHoldout,
        sends: r.sends,
        conversions: r.conversions,
        optOuts: r.optOuts,
        complaints: r.complaints,
      }))
    )
  );

  const feedbackRows = await db
    .select()
    .from(schema.feedbackExamples)
    .orderBy(desc(schema.feedbackExamples.createdAt))
    .limit(20);

  const now = Date.now();
  const currWeek = validLeads.filter((l) => now - l.createdAt.getTime() < 7 * 86400000);
  const prevWeek = validLeads.filter((l) => {
    const age = now - l.createdAt.getTime();
    return age >= 7 * 86400000 && age < 14 * 86400000;
  });
  const drift = detectDrift(prevWeek, currWeek);

  const [trendRow] = await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key, "weekly_trend")).limit(1);
  const [tlRow] = await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key, "learning_timeline")).limit(1);

  const configs=await db.select().from(schema.systemConfig);
  const recent=await db.select().from(schema.events).orderBy(desc(schema.events.id)).limit(50);
  const localFeedback=(await db.select().from(schema.feedbackExamples)).filter(f=>f.id.startsWith("fb_msg_"));
  const weeklyTrend=[...((trendRow?.valueJson as {items?:Array<Record<string,unknown>>})?.items??[])];
  if(localFeedback.length)weeklyTrend.push({week:"Local",approvedWithoutEditPct:Math.round(100*localFeedback.filter(f=>f.feedbackType==="approved").length/localFeedback.length)});
  return {
    weeklyTrend,
    feedbackExamples: feedbackRows.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })),
    thresholdSuggestion,
    prompts:prompts.map(p=>({...p,measured:configs.some(c=>c.key==="measured_"+p.id)})),
    evalCaseCount,
    bandits,
    drift,
    timeline:[...((tlRow?.valueJson as {items?:Array<Record<string,unknown>>})?.items??[]),...recent.filter(e=>["buyer_outcome_marked","founder_message_feedback","prompt_activated","prompt_eval_ran","threshold_accepted","holdout","reply_received"].includes(e.eventType)).reverse().map(e=>({at:e.createdAt.toISOString(),loop:"Local activity",title:e.eventType.replaceAll("_"," "),detail:e.summary}))],
  };
}

export async function buildWeeklyDigest(forceRegenerate = false) {
  const db = await dbWithSeed();
  if (!forceRegenerate) {
    const [cached] = await db
      .select()
      .from(schema.systemConfig)
      .where(eq(schema.systemConfig.key, "last_digest"))
      .limit(1);
    if (cached?.valueJson && Date.now()-cached.updatedAt.getTime()<60000 && Object.keys(cached.valueJson).length > 0) {
      return cached.valueJson;
    }
  }

  const since=new Date(Date.now()-7*86400000);
  const allLeads=(await db.select().from(schema.leads).where(gte(schema.leads.createdAt,since))).filter(l=>!l.deletedAt&&!l.isSpam);
  const allReplies=await db.select().from(schema.replies).where(gte(schema.replies.createdAt,since)).orderBy(desc(schema.replies.createdAt));
  const {foundingMinScore:high,nurtureMinScore:mid}=await getSystemThresholds();
  const intentMix=[
    {bucket:high+"+ High",count:allLeads.filter(l=>l.intentScore>=high).length},
    {bucket:mid+"–"+(high-1)+" Mid",count:allLeads.filter(l=>l.intentScore<high&&l.intentScore>=mid).length},
    {bucket:"<"+mid+" Low",count:allLeads.filter(l=>l.intentScore<mid).length},
  ];

  const archStats = new Map<string, { count: number; high: number }>();
  const prodStats = new Map<string, number>();
  for (const l of allLeads) {
    const cur = archStats.get(l.archetype) ?? { count: 0, high: 0 };
    cur.count++;
    if (l.intentScore >= high) cur.high++;
    archStats.set(l.archetype, cur);
    if(!l.marketingPaused && l.route!=="city_waitlist")prodStats.set(l.bestFirstProduct, (prodStats.get(l.bestFirstProduct) ?? 0) + 1);
  }
  const topArchetypes = Array.from(archStats.entries())
    .map(([id, s]) => ({
      name: ARCHETYPES[id as ArchetypeId]?.name ?? id,
      count: s.count,
      highIntentPct: s.count ? Math.round((s.high / s.count) * 100) : 0,
    }))
    .sort((a, b) => b.highIntentPct - a.highIntentPct);

  const topProducts = Array.from(prodStats.entries())
    .map(([id, count]) => ({ name: PRODUCTS[id as ProductId]?.name ?? id, count }))
    .sort((a, b) => b.count - a.count);

  const compMap = new Map<TouchpointId, string[]>();
  for (const r of allReplies) {
    if(detectSafetyAndSpecialFlags(r.text).flags.some(f=>SAFETY_FLAGS.has(f)||f==="abusive_text"))continue;
    if (r.sentiment === "negative" || r.isComplaint || r.isDeliveryDelay) {
      const tp = r.touchpoint as TouchpointId;
      compMap.set(tp, [...(compMap.get(tp) ?? []), (r.isSeed?"[Simulated] ":"[Local] ")+r.text]);
    }
  }
  const complaintsByTouchpoint = Array.from(compMap.entries())
    .map(([touchpoint, quotes]) => ({
      touchpoint,
      count: quotes.length,
      quotes: Array.from(new Set(quotes)).slice(0, 3),
    }))
    .sort((a, b) => b.count - a.count);

  const budget = await checkAiBudget();
  const narrative = await generateDigestNarrative({allowed:chosen(),
    summaryStats:allLeads.length+" eligible sign-ups in seven days, including "+allLeads.filter(l=>l.isSeed).length+" simulations. "+intentMix[0].count+" scored at least "+high+". "+(topArchetypes.length?topArchetypes[0].name+" had the largest high-intent share ("+topArchetypes[0].highIntentPct+"% of "+topArchetypes[0].count+"). ":"")+(complaintsByTouchpoint.length?"Most reported issue area was "+complaintsByTouchpoint[0].touchpoint+" ("+complaintsByTouchpoint[0].count+" replies).":"No recorded complaints."),
    quotes:complaintsByTouchpoint.flatMap(c=>c.quotes).filter(q=>selection("digest",chosen())==="ollama"||q.startsWith("[Simulated]")),
    underBudget: budget.underBudget,
  });

  const payload = {
    generatedAt: new Date().toISOString(),seedCount:allLeads.filter(l=>l.isSeed).length,localCount:allLeads.filter(l=>!l.isSeed).length,
    mode: narrative.mode,provider:"provider" in narrative?narrative.provider:"rules",
    headline: narrative.headline,
    summary: narrative.summary,
    intentMix,
    topArchetypes,
    topProducts,
    complaintsByTouchpoint,
    learnedThisWeek: narrative.learned_this_week,
    nextWeekExperiments: narrative.next_week_experiments,
  };

  await db
    .insert(schema.systemConfig)
    .values({ key: "last_digest", valueJson: payload as unknown as Record<string, unknown>, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.systemConfig.key,
      set: { valueJson: payload as unknown as Record<string, unknown>, updatedAt: new Date() },
    });

  return payload;
}

/** One consistent snapshot for every founder screen. */
export async function getDesk() {
  const leads = (await listLeadsForDashboard("all", "")).filter((l) => !l.deletedAt);
  const db = await ensureDbReady();
  const names = new Map(leads.map((l) => [l.id, l.name]));
  const replies = await db.select().from(schema.replies).orderBy(desc(schema.replies.createdAt));
  return {
    leads,
    replies: replies.map((r) => ({ ...r, leadName: names.get(r.leadId) ?? "Unknown", createdAt: r.createdAt.toISOString() })),
    metrics: await getLiveMetrics(),
    deliveries: await recentDeliveries(db, await db.select().from(schema.leads)),
  };
}

export async function listLeadsForDashboard(filter: string, q: string) {
  const db = await dbWithSeed();
  const all = await db.select().from(schema.leads).orderBy(desc(schema.leads.createdAt));
  const pendingMsgs = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.approvalStatus, "pending_approval")).orderBy(desc(schema.messages.createdAt));
  const holdoutIds = new Set((await db.select().from(schema.experiments)).filter((x) => x.isHoldout).map((x) => x.id));
  const pendingByLead = new Map<string, (typeof pendingMsgs)[number]>();
  for (const m of pendingMsgs) {
    if (!pendingByLead.has(m.leadId)) pendingByLead.set(m.leadId, m);
  }

  let rows = all;
  if (filter === "real") rows = rows.filter((l) => !l.isSeed);
  else if (filter === "pending") rows = rows.filter((l) => pendingByLead.has(l.id));
  else if (filter === "founding") rows = rows.filter((l) => l.route === "founding_tester");
  else if (filter === "review") rows = rows.filter((l) => l.needsHumanReview && !l.resolvedAt);
  else if (filter === "buyers") rows = rows.filter((l) => l.becameBuyer);
  else if (filter === "ai_pending") rows = rows.filter((l) => l.aiPending);

  if (q.trim()) {
    const needle = q.trim().toLowerCase();
    rows = rows.filter(
      (l) =>
        l.name.toLowerCase().includes(needle) ||
        l.email.toLowerCase().includes(needle) ||
        (l.city ?? "").toLowerCase().includes(needle) ||
        l.flagsJson.some((f) => f.toLowerCase().includes(needle)) ||
        l.openAnswer.toLowerCase().includes(needle)
    );
  }

  const details = await describeLeads(db, rows);
  return rows.map((l) => {
    const pm = pendingByLead.get(l.id);
    return {
      ...details.get(l.id)!,
      mergedCount: l.mergedCount,
      doubleOptInConfirmed: l.doubleOptInConfirmed,
      id: l.id,
      publicToken: l.publicToken,
      name: l.name,
      email: l.email,
      city: l.city,
      pincode: l.pincode,
      language: l.language,
      archetype: l.archetype,
      sleepScore: l.sleepScore,
      intentScore: l.intentScore,
      confidence: l.confidence,
      reasons: l.reasonsJson,
      flags: l.flagsJson,
      route: l.route,
      routeReason: l.routeReason,
      bestFirstProduct: l.bestFirstProduct,
      becameBuyer: l.becameBuyer,
      needsHumanReview: l.needsHumanReview,
      marketingPaused: l.marketingPaused,
      aiPending: l.aiPending,
      aiMode: l.aiMode,
      promptVersion: l.promptVersion,
      isSeed: l.isSeed,
      isSpam: l.isSpam,
      deletedAt: l.deletedAt?.toISOString() ?? null,
      resolvedAt: l.resolvedAt?.toISOString() ?? null,
      humanReviewNote: l.humanReviewNote,
      openAnswer: l.openAnswer,
      journeyStage: l.journeyStage,
      referralCount: l.referralCount,
      bedtime: l.bedtime,
      emailConsent: l.emailConsent,
      pauseReason: l.pauseReason,
      unsubscribedAt: l.unsubscribedAt?.toISOString() ?? null,
      holdout: !!l.experimentVariantId && holdoutIds.has(l.experimentVariantId) && ["night_2", "week_1", "reorder"].includes(l.journeyStage),
      createdAt: l.createdAt.toISOString(),
      pendingMessage: pm
        ? {
            id: pm.id,
            kind: pm.kind,
            subject: pm.subject,
            body: pm.body,
            claimCheckPassed: pm.claimCheckPassed,
            claimCheckReason: pm.claimCheckReason,
          }
        : null,
    };
  });
}
