import { createHash } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { checkClaimsByRules, isInSleepWindow, SAFETY_FLAGS, type FlagCode } from "@/lib/domain/rules";
import { eveningTip } from "@/lib/domain/evening-tips";
import { sendEmail } from "@/lib/email/local";
import { getAppBaseUrl } from "@/lib/utils";
import type { SchedulerConfig } from "./scheduler-auth";
import { validNuggetHours } from "./nugget-schedule";

const ROUTES = new Set(["founding_tester", "archetype_nurture", "launch_updates"]);
const INTERVAL = 60 * 60_000;
const DAY = 24 * 60 * 60_000;
const MAX_PER_DAY = 3;
type Lead = typeof schema.leads.$inferSelect;
type Msg = typeof schema.messages.$inferSelect;
const sequence = [
  { kind: "nugget_1", subject: "Your evening nugget 1", body: (lead: Lead) => eveningTip(lead.archetype) },
  { kind: "nugget_2", subject: "Your evening nugget 2", body: (_lead: Lead) => "Tonight, try keeping your phone out of reach for one quiet moment. What tiny evening cue would you actually look forward to repeating?" },
  { kind: "nugget_3", subject: "Your evening nugget 3", body: (_lead: Lead) => "A small nightly pause, not a pill. Which little ritual felt easiest to make time for? You can share your thoughts from your journey page. Thanks for being part of this concept demo." },
] as const;
function eligible(lead: Lead, owner: string) {
  return lead.email.trim().toLowerCase() === owner && !lead.isSeed && !lead.isSpam && !lead.deletedAt
      && !lead.marketingPaused && !lead.unsubscribedAt && !lead.needsHumanReview
      && lead.emailConsent && lead.doubleOptInConfirmed && ROUTES.has(lead.route)
      && !lead.flagsJson.some(f => SAFETY_FLAGS.has(f as FlagCode) || ["stop_request","abusive_text","bot_burst","disposable_email","fake_phone","prompt_injection"].includes(f));
}
function isNugget(m: Msg) {
  return sequence.some(step => m.kind === step.kind) && m.promptVersion === "owner-nuggets-v1" && !m.isSeed;
}
function istMinute(date: Date) {
  const ist = new Date(date.getTime() + 330 * 60_000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}

/** Whether the earlier owner sequence still has something to do, so an idle tick can stay read-only. */
export async function ownerNuggetsNeedTick(config: SchedulerConfig, now = new Date()): Promise<boolean> {
  if (now.getTime() > config.notBefore.getTime() + 2 * DAY) return false;
  const db = await ensureDbReady();
  const owners = await db.select().from(schema.leads).where(and(eq(schema.leads.email, config.owner), isNull(schema.leads.deletedAt))).limit(2);
  if (owners.length !== 1) return false;
  const nuggets = (await db.select().from(schema.messages).where(eq(schema.messages.leadId, owners[0].id))).filter(isNugget);
  if (!nuggets.length) {
    const confirmations = await db.select().from(schema.events).where(and(eq(schema.events.leadId, owners[0].id), eq(schema.events.eventType, "double_opt_in_confirmed")));
    return confirmations.some(e => validNuggetHours(e.detailJson.nuggetHours));
  }
  const queued = nuggets.filter(m => m.deliveryStatus === "queued");
  return nuggets.some(m => m.deliveryStatus === "sending")
    || queued.some(m => !eligible(owners[0], config.owner) || Date.parse(m.scheduledFor ?? "") <= now.getTime());
}

type TickOptions = { config: SchedulerConfig; now?: Date; sender?: typeof sendEmail };
/** The caller must hold the Sheet write lease. A single owner-only, pre-authorized fixed sequence. */
export async function runScheduledNuggets({ config, now = new Date(), sender = sendEmail }: TickOptions) {
  const db = await ensureDbReady();
  const summary = { queued: 0, sent: 0, skipped: 0, attempted: 0, done: false };
  // Stop the demonstration (and its recurring trigger) after a two-day activation window.
  if(now.getTime() > config.notBefore.getTime()+2*DAY) return {...summary,done:true};
  // Reject ambiguous duplicate owners rather than sending twice.
  const owners = await db.select().from(schema.leads).where(and(eq(schema.leads.email, config.owner), isNull(schema.leads.deletedAt))).limit(2);
  if (owners.length !== 1) return summary;
  const lead = owners[0];
  let all = await db.select().from(schema.messages).where(eq(schema.messages.leadId,lead.id));
  if (!eligible(lead, config.owner)) {
    for(const m of all.filter(m => isNugget(m) && m.deliveryStatus === "queued")) {
      await db.update(schema.messages).set({ approvalStatus:"paused", deliveryStatus:"skipped_stopped", deliveryNote:"Automation stopped: consent, route, or safety changed." }).where(eq(schema.messages.id,m.id));
      summary.skipped++;
    }
    return {...summary,done:all.some(isNugget)};
  }
  const [confirmation] = await db.select().from(schema.events).where(and(eq(schema.events.leadId,lead.id), eq(schema.events.eventType,"double_opt_in_confirmed"))).orderBy(desc(schema.events.createdAt)).limit(1);
  // No backfill to old contacts. Require the owner to confirm after the deliberate activation.
  if (!confirmation || confirmation.createdAt < config.notBefore || confirmation.createdAt > now) return summary;
  const hours = confirmation.detailJson.nuggetHours;
  // Legacy auto-confirmed GET events did not record explicit consent or a schedule. Never enroll them.
  if (!validNuggetHours(hours)) return summary;
  const plan = sequence.slice(0,hours.length);
  for (const [index,step] of plan.entries()) {
    const id = "auto_" + lead.id + "_" + step.kind;
    if (all.some(m => m.id===id)) continue;
    const body = step.body(lead);
    if (!checkClaimsByRules(body).passed) continue;
    await db.insert(schema.messages).values({
      id, leadId:lead.id, channel:"email", kind:step.kind, body, subject:step.subject,
      approvalStatus:"auto_approved", deliveryStatus:"queued", deliveryNote:"Fixed owner-demo nugget · scheduled; confirmation required.",
      promptVersion:"owner-nuggets-v1", claimCheckPassed:true, claimCheckReason:"Preconfigured safe nugget; rules checked.", isSeed:false,
      scheduledFor:new Date(confirmation.createdAt.getTime()+hours[index]*60*60_000).toISOString(), sentAt:null,
    }).onConflictDoNothing();
    summary.queued++;
  }
  all = await db.select().from(schema.messages).where(eq(schema.messages.leadId,lead.id));
  const nuggets = all.filter(isNugget);
  // A prior ambiguous send was fenced durably before contact. Never retry it.
  for (const m of nuggets.filter(m=>m.deliveryStatus==="sending")) {
    await db.update(schema.messages).set({ deliveryStatus:"failed", deliveryNote:"Previous attempt outcome unknown; no duplicate retry." }).where(eq(schema.messages.id,m.id));
  }
  if (isInSleepWindow(lead.bedtime, istMinute(now))) return summary;
  // An activation-scoped, recipient-free attempt ledger survives deletion/re-entry
  // and prevents another owner test lead from issuing the same three nuggets.
  const ledgerKey="owner_demo_activation_"+createHash("sha256").update(config.notBefore.toISOString()).digest("hex");
  const [ledger]=await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key,ledgerKey));
  const attempted=(ledger?.valueJson.attempted ?? {}) as Partial<Record<string,number>>;
  if(plan.every(step=>Object.hasOwn(attempted,step.kind))) return {...summary,done:true};
  const attempts=Object.values(attempted).filter((x):x is number=>typeof x==="number" && Number.isFinite(x));
  if(attempts.filter(at=>now.getTime()-at<DAY).length >= MAX_PER_DAY
      || attempts.some(at=>now.getTime()-at<INTERVAL)) return summary;
  // Only send one step each tick, in order, even if the scheduler was asleep for days.
  const next = plan.map(step=>nuggets.find(m=>m.kind===step.kind)).find(m=>m?.deliveryStatus==="queued");
  if(!next || next.approvalStatus!=="auto_approved" || next.channel!=="email" || !next.claimCheckPassed || !next.scheduledFor
      || !Number.isFinite(Date.parse(next.scheduledFor)) || Date.parse(next.scheduledFor)>now.getTime()) return summary;
  const step=plan.find(step=>step.kind===next.kind)!;
  if (Object.hasOwn(attempted,step.kind)) {
    await db.update(schema.messages).set({approvalStatus:"paused",deliveryStatus:"skipped_stopped",deliveryNote:"This activation already attempted this nugget; no repeat."}).where(eq(schema.messages.id,next.id));
    return summary;
  }
  // A tampered sheet/draft cannot swap in arbitrary content.
  if(next.subject!==step.subject || next.body!==step.body(lead) || !checkClaimsByRules(next.body).passed) return summary;
  const base=getAppBaseUrl(), unsub=base+"/unsubscribe/"+lead.publicToken,journey=base+"/result/"+lead.publicToken;
  // sendEmail's sheet fence commits this state + reservation before the provider call.
  await db.update(schema.messages).set({deliveryStatus:"sending", sentAt:now, deliveryNote:"Automatic owner-demo attempt reserved; no retries."}).where(eq(schema.messages.id,next.id));
  const valueJson={attempted:{...attempted,[step.kind]:now.getTime()}};
  await db.insert(schema.systemConfig).values({key:ledgerKey,valueJson}).onConflictDoUpdate({target:schema.systemConfig.key,set:{valueJson}});
  summary.attempted++;
  const outcome=await sender({to:config.owner,subject:step.subject,text:next.body+"\n\nYour sleep journey: "+journey+"\nUnsubscribe anytime: "+unsub,unsubscribeUrl:unsub,journeyUrl:journey});
  const sent=outcome.deliveryStatus==="sent";
  await db.update(schema.messages).set({approvalStatus:"auto_sent",deliveryStatus:outcome.deliveryStatus,deliveryNote:outcome.note,providerMessageId:outcome.providerMessageId??null}).where(eq(schema.messages.id,next.id));
  await db.insert(schema.events).values({leadId:lead.id,eventType:"automatic_nugget",actor:"system",summary:sent?"Owner-demo nugget sent.":"Owner-demo nugget attempted; no live delivery confirmed.",detailJson:{kind:next.kind,deliveryStatus:outcome.deliveryStatus}});
  summary.sent=sent?1:0;
  summary.done=plan.every(candidate=>candidate.kind===step.kind||Object.hasOwn(attempted,candidate.kind));
  return summary;
}
