import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { ensureDbReady,schema } from "@/db";
import { ownerMailAppAddress } from "@/lib/email/local";

type Env=Record<string,string|undefined>;
export type MailDemo={id:string;secret:string};
export function activePrivateDemo(env:Env=process.env):MailDemo|null{
  const id=env.SOO_MAILAPP_ACTIVATION_ID||"",secret=env.SOO_MAILAPP_DEMO_SECRET||"";
  if(!ownerMailAppAddress(env)||!(/^[A-Za-z0-9_-]{16,64}$/.test(id))||!(/^[a-f0-9]{64}$/.test(secret))||secret===env.SOO_SHEET_SECRET||secret===env.SOO_SCHEDULER_SECRET)return null;
  return {id,secret};
}
export function verifiedDemoInvite(candidate:unknown,env:Env=process.env){
  const config=activePrivateDemo(env);
  if(!config||typeof candidate!=="string"||!(/^[a-f0-9]{64}$/.test(candidate)))return null;
  return timingSafeEqual(Buffer.from(candidate,"hex"),Buffer.from(config.secret,"hex"))?config:null;
}
function boundedInteger(value:string|undefined,fallback:number,max:number){
  const text=(value||"").trim();
  return /^\d{1,3}$/.test(text)&&Number(text)<=max?Number(text):fallback;
}
/** Scorecards per IST day for signups without the private invite. Unset or 0 keeps the public form preview-only. */
export function publicScorecardLimit(env:Env=process.env){
  return activePrivateDemo(env)?boundedInteger(env.SOO_MAILAPP_PUBLIC_DAILY_LIMIT,0,40):0;
}
/** Distinct recipients per activation. Apps Script enforces its own copy of this limit. */
function recipientLimit(env:Env=process.env){
  return Math.max(1,boundedInteger(env.SOO_MAILAPP_RECIPIENT_LIMIT,10,50));
}

const HOUR=60*60_000;
const PER_ADDRESS_HOURLY=3;
const SCORECARD_ROUTES=["founding_tester","archetype_nurture","launch_updates","city_waitlist"];
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const istDay=(at:number)=>new Date(at+330*60_000).toISOString().slice(0,10);
type Lead = typeof schema.leads.$inferSelect;
export type GrantSource="invite"|"public";

/** The activation this person may be emailed under, or undefined when no permission is recorded. */
export async function demoGrantFor(leadId:string,env:Env=process.env):Promise<string|undefined>{
  const config=activePrivateDemo(env);
  if(!config)return undefined;
  const db=await ensureDbReady();
  const [grant]=await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key,"mail_demo_grant_"+leadId)).limit(1);
  return grant?.valueJson.activation_id===config.id?config.id:undefined;
}

/** A person whose earlier scorecard was refused before it was attempted may use the same permission again. */
async function canReuseGrant(config:MailDemo,lead:Lead){
  if(await demoGrantFor(lead.id)!==config.id)return false;
  const db=await ensureDbReady();
  const earlier=await db.select().from(schema.messages).where(and(eq(schema.messages.leadId,lead.id),eq(schema.messages.kind,"result_email"),eq(schema.messages.deliveryStatus,"failed")));
  const everSent=await db.select({id:schema.messages.id}).from(schema.messages).where(and(eq(schema.messages.leadId,lead.id),eq(schema.messages.kind,"result_email"),eq(schema.messages.deliveryStatus,"sent"))).limit(1);
  return !everSent.length&&earlier.length>0&&earlier.every(m=>m.deliveryNote?.startsWith("Not sent:"));
}

/**
 * Records permission for one scorecard to a saved, consented, unpaused signup.
 * Bounded per activation, per network address and (without an invite) per day.
 * Apps Script checks the grant and its own limits again. Caller holds the Sheet write lease.
 */
export async function grantDemoResult(config:MailDemo,lead:Lead,ip:string,{now=Date.now(),source="invite" as GrantSource,env=process.env as Env}={}){
  if(!lead.emailConsent||lead.unsubscribedAt||lead.deletedAt||lead.isSpam||lead.isSeed)return false;
  if(lead.marketingPaused||lead.needsHumanReview||!SCORECARD_ROUTES.includes(lead.route))return false;
  const recipientHash=digest(lead.email.trim().toLowerCase());
  const ipHash=createHmac("sha256",config.secret).update(ip.trim()||"unknown").digest("hex");
  const key="mail_demo_activation_"+digest(config.id);
  const db=await ensureDbReady();
  const [old]=await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key,key)).limit(1);
  const recipients=(old?.valueJson.recipients??[]) as string[];
  const rate=(old?.valueJson.rate??[]) as Array<{hash:string,at:number}>;
  const daily=(old?.valueJson.public??{}) as {day?:string,count?:number};
  if(!Array.isArray(recipients)||!Array.isArray(rate))return false;
  if(recipients.includes(recipientHash))return canReuseGrant(config,lead);
  if(recipients.length>=recipientLimit(env))return false;
  const recent=rate.filter(v=>typeof v.at==="number"&&now-v.at<HOUR&&now>=v.at);
  if(recent.filter(v=>v.hash===ipHash).length>=PER_ADDRESS_HOURLY)return false;
  const today=istDay(now),usedToday=daily.day===today?Number(daily.count)||0:0;
  if(source==="public"&&usedToday>=publicScorecardLimit(env))return false;
  const ledger={recipients:[...recipients,recipientHash],rate:[...recent,{hash:ipHash,at:now}],public:{day:today,count:usedToday+(source==="public"?1:0)}};
  await db.insert(schema.systemConfig).values({key,valueJson:ledger}).onConflictDoUpdate({target:schema.systemConfig.key,set:{valueJson:ledger}});
  const grantKey="mail_demo_grant_"+lead.id, valueJson={activation_id:config.id,recipient_hash:recipientHash,source};
  await db.insert(schema.systemConfig).values({key:grantKey,valueJson}).onConflictDoUpdate({target:schema.systemConfig.key,set:{valueJson}});
  return true;
}
