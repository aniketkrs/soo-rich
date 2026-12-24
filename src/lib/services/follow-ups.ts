import { and, desc, eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { FOLLOW_UP_STEPS, FOLLOW_UP_VERSION } from "@/lib/domain/follow-up-content";
import { checkClaimsByRules, isInSleepWindow, SAFETY_FLAGS, type FlagCode } from "@/lib/domain/rules";
import { sendEmail } from "@/lib/email/local";
import { getAppBaseUrl } from "@/lib/utils";
import { validNuggetHours } from "./nugget-schedule";
import { demoGrantFor } from "./private-mail-demo";

type Lead = typeof schema.leads.$inferSelect;
type Message = typeof schema.messages.$inferSelect;
export type FollowUpSchedule = { enabled: boolean; minutes: number[] };

export const FOLLOW_UP_CONFIG_KEY = "follow_up_schedule";
export const DEFAULT_FOLLOW_UPS: FollowUpSchedule = { enabled: true, minutes: [10] };

const MINUTE = 60_000;
const MIN_GAP_MINUTES = 10;
const MAX_DELAY_MINUTES = 24 * 60;
/** A note this late no longer belongs to the evening it was written for. */
const EXPIRES_AFTER = 24 * 60 * MINUTE;
const RETRY_AFTER = 60 * MINUTE;
const MAX_REFUSALS = 3;
/** Keeps one scheduler tick inside the function and lease time limits. */
const MAX_SENDS_PER_TICK = 2;
const ROUTES = new Set(["founding_tester", "archetype_nurture", "launch_updates"]);
const STOP_FLAGS = new Set(["stop_request", "abusive_text", "bot_burst", "disposable_email", "fake_phone", "prompt_injection"]);

export function validFollowUpMinutes(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= FOLLOW_UP_STEPS.length
    && value.every((m, i) => Number.isInteger(m) && m <= MAX_DELAY_MINUTES && m - (i ? value[i - 1] : 0) >= MIN_GAP_MINUTES);
}

export async function getFollowUpSchedule(): Promise<FollowUpSchedule> {
  const db = await ensureDbReady();
  const [saved] = await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key, FOLLOW_UP_CONFIG_KEY)).limit(1);
  if (!saved) return { ...DEFAULT_FOLLOW_UPS, minutes: [...DEFAULT_FOLLOW_UPS.minutes] };
  const { enabled, minutes } = saved.valueJson;
  if (typeof enabled !== "boolean" || !validFollowUpMinutes(minutes)) throw Error("Invalid saved follow-up schedule.");
  return { enabled, minutes };
}

export async function setFollowUpSchedule({ enabled, minutes }: FollowUpSchedule) {
  if (!validFollowUpMinutes(minutes)) throw Error("Invalid follow-up schedule.");
  const db = await ensureDbReady(), valueJson = { enabled, minutes }, updatedAt = new Date();
  await db.insert(schema.systemConfig).values({ key: FOLLOW_UP_CONFIG_KEY, valueJson, updatedAt })
    .onConflictDoUpdate({ target: schema.systemConfig.key, set: { valueJson, updatedAt } });
}

/** True once the person pressed Confirm. Confirmations recorded by the earlier hours-based schedule still count. */
export async function hasConfirmedFollowUps(leadId: string): Promise<boolean> {
  const db = await ensureDbReady();
  const [latest] = await db.select().from(schema.events)
    .where(and(eq(schema.events.leadId, leadId), eq(schema.events.eventType, "double_opt_in_confirmed")))
    .orderBy(desc(schema.events.createdAt)).limit(1);
  return !!latest && (Array.isArray(latest.detailJson.followUpMinutes) || validNuggetHours(latest.detailJson.nuggetHours));
}

/** Records an explicit confirmation and stores its follow-ups with fixed due times. Later schedule edits do not move them. */
export async function confirmFollowUps(lead: Lead, now = new Date()) {
  const db = await ensureDbReady(), schedule = await getFollowUpSchedule();
  const minutes = schedule.enabled ? schedule.minutes : [];
  await db.update(schema.leads).set({ doubleOptInConfirmed: true, updatedAt: now }).where(eq(schema.leads.id, lead.id));
  await db.insert(schema.events).values({
    leadId: lead.id, eventType: "double_opt_in_confirmed", actor: "lead", createdAt: now,
    summary: "Email updates confirmed explicitly.", detailJson: { followUpMinutes: minutes },
  });
  if (!ROUTES.has(lead.route)) return;
  for (const [index, delay] of minutes.entries()) {
    const step = FOLLOW_UP_STEPS[index], body = step.body(lead.archetype);
    await db.insert(schema.messages).values({
      id: `followup_${lead.id}_${index + 1}`, leadId: lead.id, channel: "email", kind: step.kind,
      subject: step.subject, body, approvalStatus: "auto_approved", deliveryStatus: "queued",
      deliveryNote: "Scheduled after the person confirmed email updates.", promptVersion: FOLLOW_UP_VERSION,
      claimCheckPassed: checkClaimsByRules(body).passed, claimCheckReason: "Fixed follow-up text; rules checked.",
      scheduledFor: new Date(now.getTime() + delay * MINUTE).toISOString(), isSeed: false, createdAt: now,
    }).onConflictDoNothing();
  }
}

/** Why this person must not get another automatic note, or null when they may. */
export function followUpStopReason(lead: Lead | undefined): string | null {
  if (!lead || lead.deletedAt) return "their data was deleted";
  if (lead.unsubscribedAt) return "they opted out";
  if (!lead.emailConsent || !lead.doubleOptInConfirmed) return "email updates are not confirmed";
  if (lead.isSpam || lead.isSeed) return "not a real sign-up";
  if (lead.marketingPaused || lead.needsHumanReview) return "their journey is paused";
  if (!ROUTES.has(lead.route) || lead.flagsJson.some((f) => SAFETY_FLAGS.has(f as FlagCode) || STOP_FLAGS.has(f))) return "their route does not allow automatic notes";
  return null;
}

function istMinuteOfDay(date: Date) {
  const ist = new Date(date.getTime() + 330 * MINUTE);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}
const dueAt = (message: Message) => Date.parse(message.scheduledFor ?? "");
const wasAttempted = (message: Message) => message.sentAt !== null;

type Action =
  | { type: "close"; message: Message; approvalStatus: string; deliveryStatus: string; note: string }
  | { type: "send"; message: Message; lead: Lead };

/** Decides what one tick should do. Reads only, so an idle tick never takes the write lease. */
export async function planFollowUps(now = new Date()): Promise<Action[]> {
  const db = await ensureDbReady();
  const all = await db.select().from(schema.messages).where(and(eq(schema.messages.promptVersion, FOLLOW_UP_VERSION), eq(schema.messages.isSeed, false)));
  const open = all.filter((m) => m.approvalStatus === "auto_approved" && ["queued", "sending"].includes(m.deliveryStatus)).sort((a, b) => dueAt(a) - dueAt(b));
  if (!open.length) return [];
  const { enabled } = await getFollowUpSchedule();
  const leads = new Map((await db.select().from(schema.leads)).map((l) => [l.id, l]));
  const refusals = await db.select().from(schema.events).where(eq(schema.events.eventType, "follow_up_refused"));
  const actions: Action[] = [], sendingTo = new Set<string>();

  for (const message of open) {
    const close = (approvalStatus: string, deliveryStatus: string, note: string) => actions.push({ type: "close", message, approvalStatus, deliveryStatus, note });
    // Only one writer holds the lease, so a row still marked "sending" belongs to a run that died mid-send.
    if (message.deliveryStatus === "sending") { close("auto_sent", "failed", "The attempt was interrupted. Not retried, because it may have gone out."); continue; }
    const lead = leads.get(message.leadId), stopReason = followUpStopReason(lead);
    // A founder's pause can be lifted, so it holds the note instead of cancelling it.
    if (lead?.pauseReason === "Paused by founder" && !lead.unsubscribedAt && !lead.deletedAt && now.getTime() - dueAt(message) <= EXPIRES_AFTER) continue;
    if (stopReason || !lead) { close("paused", "skipped_stopped", `Stopped: ${stopReason}.`); continue; }
    const step = FOLLOW_UP_STEPS.find((s) => s.kind === message.kind);
    if (!step || message.subject !== step.subject || message.body !== step.body(lead.archetype) || !message.claimCheckPassed || !Number.isFinite(dueAt(message))) {
      close("paused", "skipped_stopped", "Stopped: the saved text no longer matches the approved follow-up."); continue;
    }
    if (!enabled || dueAt(message) > now.getTime()) continue;
    if (now.getTime() - dueAt(message) > EXPIRES_AFTER) { close("paused", "skipped_stopped", "Skipped: more than a day late."); continue; }
    if (isInSleepWindow(lead.bedtime, istMinuteOfDay(now)) || sendingTo.has(lead.id)) continue;

    const own = refusals.filter((e) => e.detailJson.messageId === message.id);
    if (own.length >= MAX_REFUSALS) { close("auto_sent", "failed", "Not sent: the mail service refused it three times."); continue; }
    if (own.some((e) => now.getTime() - e.createdAt.getTime() < RETRY_AFTER)) continue;

    // After quiet hours several notes can be due together. Keep the planned gap, up to an hour.
    const earlier = all.filter((m) => m.leadId === lead.id && m.id !== message.id && wasAttempted(m)).sort((a, b) => b.sentAt!.getTime() - a.sentAt!.getTime())[0];
    if (earlier && now.getTime() - earlier.sentAt!.getTime() < Math.min(60 * MINUTE, Math.abs(dueAt(message) - dueAt(earlier)))) continue;
    if (sendingTo.size >= MAX_SENDS_PER_TICK) continue;
    sendingTo.add(lead.id);
    actions.push({ type: "send", message, lead });
  }
  return actions;
}

/** Carries out one tick. The caller must hold the Sheet write lease. */
export async function runFollowUps({ now = new Date(), sender = sendEmail }: { now?: Date; sender?: typeof sendEmail } = {}) {
  const db = await ensureDbReady(), summary = { sent: 0, attempted: 0, skipped: 0 };
  for (const action of await planFollowUps(now)) {
    const { message } = action;
    const update = (values: Partial<typeof schema.messages.$inferInsert>) => db.update(schema.messages).set(values).where(eq(schema.messages.id, message.id));
    if (action.type === "close") {
      await update({ approvalStatus: action.approvalStatus, deliveryStatus: action.deliveryStatus, deliveryNote: action.note });
      summary.skipped++;
      continue;
    }
    const { lead } = action, base = getAppBaseUrl();
    const journeyUrl = `${base}/result/${lead.publicToken}`, unsubscribeUrl = `${base}/unsubscribe/${lead.publicToken}`;
    // sendEmail commits this state with its duplicate guard before it contacts the provider.
    await update({ deliveryStatus: "sending", sentAt: now, deliveryNote: "Sending now." });
    summary.attempted++;
    const outcome = await sender({
      to: lead.email, subject: message.subject!, journeyUrl, unsubscribeUrl, demoActivationId: await demoGrantFor(lead.id),
      text: `${message.body}\n\nYour sleep journey: ${journeyUrl}\nUnsubscribe anytime: ${unsubscribeUrl}`,
    });
    if (outcome.retrySafe) {
      await update({ deliveryStatus: "queued", sentAt: null, deliveryNote: outcome.note + " Will try again." });
      await db.insert(schema.events).values({ leadId: lead.id, eventType: "follow_up_refused", actor: "system", createdAt: now, summary: outcome.note, detailJson: { messageId: message.id } });
      continue;
    }
    const sent = outcome.deliveryStatus === "sent";
    await update({ approvalStatus: "auto_sent", deliveryStatus: outcome.deliveryStatus, deliveryNote: outcome.note, providerMessageId: outcome.providerMessageId ?? null, sentAt: sent ? now : null });
    await db.insert(schema.events).values({
      leadId: lead.id, eventType: "follow_up", actor: "system", createdAt: now,
      summary: sent ? "Follow-up email accepted for delivery." : `Follow-up email not sent. ${outcome.note}`,
      detailJson: { messageId: message.id, deliveryStatus: outcome.deliveryStatus },
    });
    if (sent) summary.sent++;
  }
  return summary;
}
