import { eq, inArray } from "drizzle-orm";
import { schema, type AppDb } from "@/db";
import { ownerMailAppAddress } from "@/lib/email/local";
import { isBlocked, type DeliverySummary } from "@/lib/ui/stage";
import { followUpStopReason } from "./follow-ups";

type Lead = typeof schema.leads.$inferSelect;
type Message = typeof schema.messages.$inferSelect;

/** Every signup is in exactly one of these, so the funnel always adds up to what was received. */
export type LeadCategory = "sample" | "test" | "blocked" | "opted_out" | "review" | "paused" | "qualified";

const EXAMPLE_ADDRESS = /@(?:[^@]+\.)?example\.(?:com|org|net)$/i;

/** The owner's own address and the labelled QA names are ours, not customers. */
export function isTestLead(lead: Pick<Lead, "name" | "email">): boolean {
  const email = lead.email.trim().toLowerCase();
  return email === ownerMailAppAddress() || /^synthetic\b/i.test(lead.name.trim()) || EXAMPLE_ADDRESS.test(email);
}

export function categoryOf(lead: Lead): LeadCategory {
  if (lead.isSeed) return "sample";
  if (isTestLead(lead)) return "test";
  if (isBlocked(lead)) return "blocked";
  if (lead.unsubscribedAt) return "opted_out";
  if (lead.needsHumanReview && !lead.resolvedAt) return "review";
  return lead.marketingPaused ? "paused" : "qualified";
}

const TRIGGER_WORDS: Record<string, string> = {
  honeypot_nonempty: "A hidden field that people cannot see was filled in",
  monotonic_elapsed_too_short: "The form was sent in under a second",
  server_signup_burst: "Too many sign-ups arrived at once",
};
const FLAG_WORDS: Record<string, string> = {
  disposable_email: "Throwaway email address",
  fake_phone: "Phone number is not real",
  abusive_text: "Abusive words in the note",
};

function blockedReasons(lead: Lead, triggers: string[]): string[] {
  if (!isBlocked(lead)) return [];
  const reasons = [
    ...triggers.map((t) => TRIGGER_WORDS[t]),
    ...lead.flagsJson.map((f) => FLAG_WORDS[f]),
  ].filter((r): r is string => !!r);
  if (reasons.length) return [...new Set(reasons)];
  return [lead.flagsJson.includes("bot_burst")
    ? "Looked automated. The exact trigger was not recorded for this older sign-up"
    : "Blocked by the safety rules"];
}

const summarise = (m: Message | undefined): DeliverySummary | null => m
  ? { kind: m.kind, approvalStatus: m.approvalStatus, deliveryStatus: m.deliveryStatus, note: m.deliveryNote, scheduledFor: m.scheduledFor, sentAt: m.sentAt?.toISOString() ?? null, createdAt: m.createdAt.toISOString() }
  : null;

export const isFollowUp = (m: Pick<Message, "kind">) => /^(?:follow_up|nugget)_\d$/.test(m.kind);
const isScorecard = (m: Message) => m.kind === "result_email" && m.channel === "email";

/** The founder-only facts about each signup that are stored outside its own row. */
export async function describeLeads(db: AppDb, leads: Lead[]) {
  const ids = leads.map((l) => l.id);
  if (!ids.length) return new Map<string, never>();
  const messages = await db.select().from(schema.messages).where(inArray(schema.messages.leadId, ids));
  const signups = await db.select().from(schema.events).where(inArray(schema.events.eventType, ["lead_created", "lead_merged"]));
  const invited = new Set((await db.select().from(schema.systemConfig))
    .filter((c) => c.key.startsWith("mail_demo_grant_") && c.valueJson.source !== "public").map((c) => c.key.slice("mail_demo_grant_".length)));

  const messagesOf = new Map<string, Message[]>();
  for (const m of messages) messagesOf.set(m.leadId, [...(messagesOf.get(m.leadId) ?? []), m]);
  const triggersOf = new Map<string, string[]>();
  for (const e of signups.sort((a, b) => a.id - b.id))
    if (e.leadId && Array.isArray(e.detailJson.antiAbuseReasons)) triggersOf.set(e.leadId, e.detailJson.antiAbuseReasons as string[]);

  return new Map(leads.map((lead) => {
    const own = (messagesOf.get(lead.id) ?? []).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const followUps = own.filter(isFollowUp).sort((a, b) => Date.parse(a.scheduledFor ?? "") - Date.parse(b.scheduledFor ?? ""));
    const nextOrLast = followUps.find((m) => ["queued", "sending"].includes(m.deliveryStatus)) ?? followUps.at(-1);
    // A queued note is only closed on the next scheduler run, so say now if it will not go out.
    const stopped = nextOrLast?.deliveryStatus === "queued" ? followUpStopReason(lead) : null;
    // A repeat entry adds a preview; it must not hide that the scorecard already went out.
    const scorecards = own.filter(isScorecard);
    return [lead.id, {
      category: categoryOf(lead),
      isTest: !lead.isSeed && isTestLead(lead),
      source: lead.isSeed ? "Sample" : lead.referredByLeadId ? "Friend referral" : invited.has(lead.id) ? "Private invite" : "Website quiz",
      blockedReasons: blockedReasons(lead, triggersOf.get(lead.id) ?? []),
      scorecard: summarise(scorecards.findLast((m) => m.deliveryStatus === "sent") ?? scorecards.at(-1)),
      followUp: summarise(nextOrLast),
      followUpStopped: stopped,
    }];
  }));
}

export async function describeLead(db: AppDb, lead: Lead) {
  return (await describeLeads(db, [lead])).get(lead.id)!;
}

/** Counts that add up: `received` is every real or test signup; samples are never part of it. */
export function funnelOf(leads: Lead[]) {
  const live = leads.filter((l) => !l.deletedAt), of = (c: LeadCategory) => live.filter((l) => categoryOf(l) === c).length;
  const ours = live.filter((l) => !l.isSeed);
  return {
    received: ours.length,
    qualified: of("qualified"), review: of("review"), paused: of("paused"), blocked: of("blocked"), optedOut: of("opted_out"), test: of("test"),
    repeats: ours.reduce((n, l) => n + l.mergedCount, 0),
    sample: of("sample"),
  };
}

/** The latest automatic emails to real and test people, newest first. */
export async function recentDeliveries(db: AppDb, leads: Lead[], limit = 12) {
  const people = new Map(leads.filter((l) => !l.isSeed && !l.deletedAt).map((l) => [l.id, l]));
  const rows = await db.select().from(schema.messages).where(eq(schema.messages.channel, "email"));
  const when = (m: Message) => m.sentAt?.getTime() ?? (Date.parse(m.scheduledFor ?? "") || m.createdAt.getTime());
  return rows.filter((m) => people.has(m.leadId) && (isScorecard(m) || isFollowUp(m)))
    .sort((a, b) => when(b) - when(a)).slice(0, limit)
    .map((m) => ({ id: m.id, name: people.get(m.leadId)!.name, publicToken: people.get(m.leadId)!.publicToken, ...summarise(m)! }));
}
