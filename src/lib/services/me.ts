import { desc, eq } from "drizzle-orm";
import { schema, usesTemporaryStorage, type AppDb } from "@/db";
import { INDIA_HELPLINES } from "@/lib/domain/catalog";
import { getNight2ReminderTime } from "@/lib/domain/rules";

type Lead = typeof schema.leads.$inferSelect;

// The user screen reads only this. No scores of intent, routes, flags, reasons or drafts leave here.
export async function buildMe(db: AppDb, lead: Lead) {
  const msgs = await db.select().from(schema.messages).where(eq(schema.messages.leadId, lead.id)).orderBy(desc(schema.messages.createdAt));
  const reps = await db.select().from(schema.replies).where(eq(schema.replies.leadId, lead.id)).orderBy(desc(schema.replies.createdAt));
  // Only messages that went out (as a local demo preview). Drafts waiting for the founder are never shown.
  const visible = msgs.filter((m) => m.channel === "email" && !["pending_approval", "rejected", "blocked_claim", "paused"].includes(m.approvalStatus) && ["preview_only", "sent"].includes(m.deliveryStatus));
  const welcome = visible.filter((m) => m.kind === "result_email").at(-1) ?? null;
  const night2 = visible.find((m) => m.kind === "night_2") ?? null;
  const care = lead.route === "distress_helpline";
  return {
    firstName: lead.name.trim().split(/\s+/)[0] || "",
    sleepScore: lead.sleepScore,
    concern: lead.openAnswer,
    quizAnswers: lead.quizAnswersJson,
    bedtime: lead.bedtime,
    reminderAt: getNight2ReminderTime(lead.bedtime),
    referralCode: lead.referralCode,
    emailSaved: !!lead.email,
    emailUpdates: lead.emailConsent && !lead.unsubscribedAt,
    emailConfirmed: lead.doubleOptInConfirmed,
    paused: lead.marketingPaused && !lead.unsubscribedAt,
    optedOut: !!lead.unsubscribedAt,
    care,
    helplines: care ? INDIA_HELPLINES : [],
    stage: lead.journeyStage,
    night2Ready: ["night_2", "week_1", "reorder"].includes(lead.journeyStage),
    welcome: welcome ? { subject: welcome.subject, body: welcome.body, id: welcome.id, delivery: welcome.deliveryStatus === "sent" ? "accepted" : "unconfirmed" } : null,
    night2: night2 ? { subject: night2.subject, body: night2.body, id: night2.id } : null,
    lastReply: reps[0] ? { text: reps[0].text, at: reps[0].createdAt.toISOString() } : null,
    createdAt: lead.createdAt.toISOString(),
    // On a deployment the data lives only in that server copy, so the phone keeps its own copy of this card.
    temporary: usesTemporaryStorage(),
  };
}
