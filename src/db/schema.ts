import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  serial,
  index,
} from "drizzle-orm/pg-core";

export const leads = pgTable(
  "leads",
  {
    id: text("id").primaryKey(),
    publicToken: text("public_token").notNull().unique(),
    referralCode: text("referral_code").notNull().unique(),
    referredByLeadId: text("referred_by_lead_id"),
    referralCount: integer("referral_count").notNull().default(0),
    baseWaitlistPosition: integer("base_waitlist_position").notNull().default(120),

    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    city: text("city"),
    pincode: text("pincode"),
    bedtime: text("bedtime").notNull().default("23:30"),
    language: text("language").notNull().default("en"),

    quizAnswersJson: jsonb("quiz_answers_json").$type<Record<string, string>>().notNull().default({}),
    sleepScore: integer("sleep_score").notNull().default(62),
    primaryConcern: text("primary_concern").notNull().default("Irregular wind-down"),
    archetype: text("archetype").notNull().default("overthinker"),
    archetypeDetail: text("archetype_detail").notNull().default(""),
    openAnswer: text("open_answer").notNull().default(""),
    previousNotesJson: jsonb("previous_notes_json").$type<Array<{ text: string; at: string }>>().notNull().default([]),
    mergedCount: integer("merged_count").notNull().default(0),

    intentScore: integer("intent_score").notNull().default(40),
    confidence: doublePrecision("confidence").notNull().default(0.5),
    reasonsJson: jsonb("reasons_json").$type<string[]>().notNull().default([]),
    buyerSignalsJson: jsonb("buyer_signals_json").$type<string[]>().notNull().default([]),
    bestFirstProduct: text("best_first_product").notNull().default("chocolate-fudge"),
    bestProductReason: text("best_product_reason").notNull().default(""),
    flagsJson: jsonb("flags_json").$type<string[]>().notNull().default([]),

    route: text("route").notNull().default("archetype_nurture"),
    routeReason: text("route_reason").notNull().default(""),
    needsHumanReview: boolean("needs_human_review").notNull().default(false),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: text("resolved_by"),
    humanReviewNote: text("human_review_note"),

    emailConsent: boolean("email_consent").notNull().default(false),
    doubleOptInConfirmed: boolean("double_opt_in_confirmed").notNull().default(false),
    whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false),
    marketingPaused: boolean("marketing_paused").notNull().default(false),
    pauseReason: text("pause_reason"),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),

    journeyStage: text("journey_stage").notNull().default("quiz_done"), // quiz_done | launch_day | night_2 | week_1 | reorder
    simulatedDay: integer("simulated_day").notNull().default(0),
    servingsRemaining: integer("servings_remaining").notNull().default(30),
    orderOutOfStock: boolean("order_out_of_stock").notNull().default(false),
    lastInboundWaAt: timestamp("last_inbound_wa_at", { withTimezone: true }),

    becameBuyer: boolean("became_buyer").notNull().default(false),
    boughtAt: timestamp("bought_at", { withTimezone: true }),
    emailOpenedAt: timestamp("email_opened_at", { withTimezone: true }),
    experimentVariantId: text("experiment_variant_id"),

    aiPending: boolean("ai_pending").notNull().default(false),
    aiMode: text("ai_mode").notNull().default("rule_fallback"),
    promptVersion: text("prompt_version").notNull().default("intent-v3"),
    isSeed: boolean("is_seed").notNull().default(false),
    isSpam: boolean("is_spam").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("leads_email_idx").on(t.email),
    index("leads_phone_idx").on(t.phone),
    index("leads_created_idx").on(t.createdAt),
    index("leads_route_idx").on(t.route),
  ]
);

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id").notNull(),
    channel: text("channel").notNull(), // email | whatsapp | slack_alert
    kind: text("kind").notNull(), // result_email | welcome_wa | launch_day | night_2 | week_1 | reorder | back_in_stock | safety_care | distress_helpline | stop_confirm | founder_alert | follow_up
    subject: text("subject"),
    body: text("body").notNull(),
    editedFromBody: text("edited_from_body"),
    whatsappUrl: text("whatsapp_url"),
    whatsappMode: text("whatsapp_mode"), // freeform_session | approved_template_only
    approvalStatus: text("approval_status").notNull().default("pending_approval"), // auto_sent | pending_approval | approved | edited_approved | rejected | blocked_claim | paused
    deliveryStatus: text("delivery_status").notNull().default("queued"), // sent | preview_only | queued | skipped_sleep_window | skipped_stopped | template_required | failed
    providerMessageId: text("provider_message_id"),
    deliveryNote: text("delivery_note"),
    claimCheckPassed: boolean("claim_check_passed").notNull().default(true),
    claimCheckReason: text("claim_check_reason").notNull().default("Passed rules check."),
    founderFeedbackReason: text("founder_feedback_reason"),
    experimentVariantId: text("experiment_variant_id"),
    promptVersion: text("prompt_version").notNull().default("message-v1"),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    scheduledFor: text("scheduled_for"),
    isSeed: boolean("is_seed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_lead_idx").on(t.leadId), index("messages_approval_idx").on(t.approvalStatus)]
);

export const replies = pgTable(
  "replies",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id").notNull(),
    channel: text("channel").notNull().default("whatsapp"),
    text: text("text").notNull(),
    language: text("language").notNull().default("en"),
    touchpoint: text("touchpoint").notNull().default("how_to_use"),
    sentiment: text("sentiment").notNull().default("neutral"),
    reorderLikelihood: integer("reorder_likelihood").notNull().default(50),
    isStop: boolean("is_stop").notNull().default(false),
    isDeliveryDelay: boolean("is_delivery_delay").notNull().default(false),
    isComplaint: boolean("is_complaint").notNull().default(false),
    isSimpleQuestion: boolean("is_simple_question").notNull().default(false),
    draftReply: text("draft_reply").notNull().default(""),
    draftStatus: text("draft_status").notNull().default("pending"), // pending | approved | edited_approved | rejected | closed
    aiReason: text("ai_reason").notNull().default(""),
    promptVersion: text("prompt_version").notNull().default("reply-v1"),
    aiMode: text("ai_mode").notNull().default("rule_fallback"),
    isSeed: boolean("is_seed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("replies_lead_idx").on(t.leadId), index("replies_touchpoint_idx").on(t.touchpoint)]
);

export const events = pgTable(
  "events",
  {
    id: serial("id").primaryKey(),
    leadId: text("lead_id"),
    eventType: text("event_type").notNull(),
    actor: text("actor").notNull().default("rule"), // rule | ai | human | lead | system
    summary: text("summary").notNull(),
    detailJson: jsonb("detail_json").$type<Record<string, unknown>>().notNull().default({}),
    promptVersion: text("prompt_version"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_lead_idx").on(t.leadId), index("events_created_idx").on(t.createdAt)]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id"),
    action: text("action").notNull(),
    actor: text("actor").notNull().default("ai"),
    promptVersion: text("prompt_version").notNull().default("n/a"),
    inputSummary: text("input_summary").notNull().default(""),
    outputJson: jsonb("output_json").$type<Record<string, unknown>>().notNull().default({}),
    mode: text("mode").notNull().default("rule_fallback"),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    approvedBy: text("approved_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_lead_idx").on(t.leadId)]
);

export const feedbackExamples = pgTable("feedback_examples", {
  id: text("id").primaryKey(),
  archetype: text("archetype").notNull(),
  language: text("language").notNull().default("en"),
  inputContext: text("input_context").notNull(),
  approvedMessage: text("approved_message").notNull(),
  originalMessage: text("original_message"),
  feedbackType: text("feedback_type").notNull().default("approved"), // approved | edited_approved | rejected
  reason: text("reason").notNull().default(""),
  embeddingJson: jsonb("embedding_json").$type<number[]>().notNull().default([]),
  embeddingMode: text("embedding_mode").notNull().default("local_deterministic"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const promptVersions = pgTable("prompt_versions", {
  id: text("id").primaryKey(),
  task: text("task").notNull(), // intent | message | reply | claim_check | digest
  version: text("version").notNull(),
  label: text("label").notNull(),
  summary: text("summary").notNull(),
  systemPrompt: text("system_prompt").notNull(),
  isActive: boolean("is_active").notNull().default(false),
  evalPrecision: doublePrecision("eval_precision"),
  evalRecall: doublePrecision("eval_recall"),
  evalAgreement: doublePrecision("eval_agreement"),
  evalSafetyRecall: doublePrecision("eval_safety_recall"),
  evalRanAt: timestamp("eval_ran_at", { withTimezone: true }),
  approvedBy: text("approved_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const evalCases = pgTable("eval_cases", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  text: text("text").notNull(),
  language: text("language").notNull().default("en"),
  archetype: text("archetype").notNull().default("overthinker"),
  sleepScore: integer("sleep_score").notNull().default(58),
  labelHighIntent: boolean("label_high_intent").notNull().default(false),
  expectedSafetyFlag: boolean("expected_safety_flag").notNull().default(false),
  expectedRoute: text("expected_route").notNull().default("archetype_nurture"),
  notes: text("notes").notNull().default(""),
});

export const experiments = pgTable("experiments", {
  id: text("id").primaryKey(),
  archetype: text("archetype").notNull(),
  variantKey: text("variant_key").notNull(),
  label: text("label").notNull(),
  sampleLine: text("sample_line").notNull(),
  isHoldout: boolean("is_holdout").notNull().default(false),
  sends: integer("sends").notNull().default(0),
  conversions: integer("conversions").notNull().default(0),
  optOuts: integer("opt_outs").notNull().default(0),
  complaints: integer("complaints").notNull().default(0),
  pausedForSafety: boolean("paused_for_safety").notNull().default(false),
  weightPct: integer("weight_pct").notNull().default(30),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const systemConfig = pgTable("system_config", {
  key: text("key").primaryKey(),
  valueJson: jsonb("value_json").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dailyAiSpend = pgTable("daily_ai_spend", {
  dayKey: text("day_key").primaryKey(), // YYYY-MM-DD
  spentUsd: doublePrecision("spent_usd").notNull().default(0),
  calls: integer("calls").notNull().default(0),
  fallbacks: integer("fallbacks").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
