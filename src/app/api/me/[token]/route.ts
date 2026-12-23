import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { INDIA_HELPLINES } from "@/lib/domain/catalog";
import { getNight2ReminderTime } from "@/lib/domain/rules";
import { deleteLeadDataDPDP } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

// The user screen reads only this. No scores of intent, routes, flags, reasons or drafts leave here.
async function find(token: string) {
  const db = await ensureDbReady();
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.publicToken, token)).limit(1);
  return { db, lead: lead && !lead.deletedAt ? lead : null };
}

export async function GET(_req: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { db, lead } = await find(token);
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const msgs = await db.select().from(schema.messages).where(eq(schema.messages.leadId, lead.id)).orderBy(desc(schema.messages.createdAt));
  const reps = await db.select().from(schema.replies).where(eq(schema.replies.leadId, lead.id)).orderBy(desc(schema.replies.createdAt));
  // Only messages that went out (as a local demo preview). Drafts waiting for the founder are never shown.
  const visible = msgs.filter((m) => m.channel === "email" && !["pending_approval", "rejected", "blocked_claim", "paused"].includes(m.approvalStatus) && ["preview_only", "sent"].includes(m.deliveryStatus));
  const welcome = visible.filter((m) => m.kind === "result_email").at(-1) ?? null;
  const night2 = visible.find((m) => m.kind === "night_2") ?? null;
  const care = lead.route === "distress_helpline";
  return NextResponse.json({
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
    welcome: welcome ? { subject: welcome.subject, body: welcome.body, id: welcome.id } : null,
    night2: night2 ? { subject: night2.subject, body: night2.body, id: night2.id } : null,
    lastReply: reps[0] ? { text: reps[0].text, at: reps[0].createdAt.toISOString() } : null,
    createdAt: lead.createdAt.toISOString(),
  });
}

export async function DELETE(_req: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { lead } = await find(token);
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const res = await deleteLeadDataDPDP(lead.id);
  return NextResponse.json({ ok: res.ok });
}
