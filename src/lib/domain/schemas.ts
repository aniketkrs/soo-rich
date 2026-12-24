import { z } from "zod";

export const ArchetypeIdSchema = z.enum([
  "overthinker",
  "night_owl",
  "snoozer",
  "optimiser",
  "chaotic_sleeper",
  "im_fine",
]);

export const ProductIdSchema = z.enum([
  "chocolate-fudge",
  "hazelnut-premix",
  "evening-mint",
]);

export const TouchpointIdSchema = z.enum([
  "ad",
  "checkout",
  "delivery",
  "packaging",
  "taste",
  "how_to_use",
  "next_morning",
]);

export const IntentReadOutputSchema = z.object({
  intent_score: z.number().min(0).max(100),
  confidence: z.number().min(0).max(1),
  reasons: z.array(z.string().min(3).max(260)).min(2).max(3),
  archetype_detail: z.string().min(4).max(240),
  buyer_signals: z.array(z.string().max(60)).max(8),
  best_first_product: ProductIdSchema,
  best_product_reason: z.string().min(4).max(260),
  flags: z.array(z.string().max(60)).max(15),
});

export const ClaimCheckOutputSchema = z.object({
  safe: z.boolean(),
  violations: z.array(z.string().max(220)).max(10),
  reason: z.string().min(3).max(240),
});

export const ReplyTagOutputSchema = z.object({
  touchpoint: TouchpointIdSchema,
  sentiment: z.enum(["positive", "neutral", "negative"]),
  reorder_likelihood: z.number().min(0).max(100),
  is_stop: z.boolean(),
  is_delivery_delay: z.boolean(),
  is_complaint: z.boolean(),
  is_simple_question: z.boolean(),
  reason: z.string().min(3).max(240),
  draft_reply: z.string().min(4).max(480),
});

export const PersonalMessageOutputSchema = z.object({
  subject: z.string().min(3).max(140),
  body: z.string().min(10).max(1000),
  whatsapp_text: z.string().min(10).max(420),
  reason: z.string().min(3).max(240),
  used_claim_ids: z.array(z.string()).max(6),
});

export const WeeklyDigestOutputSchema = z.object({
  headline: z.string().min(4).max(180),
  summary: z.string().min(10).max(600),
  learned_this_week: z.array(z.string().max(240)).min(1).max(5),
  next_week_experiments: z
    .array(
      z.object({
        title: z.string().max(120),
        hypothesis: z.string().max(240),
        metric: z.string().max(120),
      })
    )
    .length(3),
});

export const LeadSubmitSchema = z.object({
  name: z.string().trim().min(1, "Please enter your name").max(100),
  email: z.string().trim().email("Please enter a valid email address").max(160),
  phone: z.string().trim().max(24).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  pincode: z.string().trim().max(12).optional().nullable(),
  bedtime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).default("23:30"),
  emailConsent: z.boolean(),
  whatsappOptIn: z.boolean().default(false),
  openAnswer: z.string().max(4000).default(""),
  quizAnswers: z.object({
    last_hour: z.string().optional(),
    wake_up: z.string().optional(),
    wind_down_taste: z.string().optional(),
    consistency: z.string().optional(),
    screen_cutoff: z.string().optional(),
    night_waking: z.string().max(40).optional(), // shown to the founder, not scored
  }),
  referredByCode: z.string().trim().max(32).optional().nullable(),
  website: z.string().optional(), // honeypot
  formLoadedAt: z.number().optional(), // legacy client wall-clock; diagnostic only
  formElapsedMs: z.number().min(0).max(86_400_000).optional(), // monotonic elapsed time, not wall clock
  cloudConsent:z.array(z.string().max(24)).max(5).optional(),
  quizFinished: z.boolean().optional(), // counts this finished quiz in the same save
  demoInvite: z.string().max(64).optional(), // private fragment token; never persisted or logged
  challenge: z.string().optional(),
  solution: z.string().optional(),
});
