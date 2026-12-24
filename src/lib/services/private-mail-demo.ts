import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { ensureDbReady,schema } from "@/db";
import { ownerMailAppAddress } from "@/lib/email/local";

export function activePrivateDemo(env:Record<string,string|undefined>=process.env){
  const id=env.SOO_MAILAPP_ACTIVATION_ID||"",secret=env.SOO_MAILAPP_DEMO_SECRET||"";
  if(!ownerMailAppAddress(env)||!(/^[A-Za-z0-9_-]{16,64}$/.test(id))||!(/^[a-f0-9]{64}$/.test(secret))||secret===env.SOO_SHEET_SECRET||secret===env.SOO_SCHEDULER_SECRET)return null;
  return {id,secret};
}
export function verifiedDemoInvite(candidate:unknown,env:Record<string,string|undefined>=process.env){
  const config=activePrivateDemo(env);
  if(!config||typeof candidate!=="string"||!(/^[a-f0-9]{64}$/.test(candidate)))return null;
  return timingSafeEqual(Buffer.from(candidate,"hex"),Buffer.from(config.secret,"hex"))?config:null;
}
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
type Lead = typeof schema.leads.$inferSelect;
/** A short optional answer is not spam or a reason to market: only the requested scorecard. */
export function shortNoteResultOnly(lead:Pick<Lead,"route"|"flagsJson"|"marketingPaused"|"needsHumanReview">){
  return lead.route==="human_review"&&lead.marketingPaused&&lead.needsHumanReview&&lead.flagsJson.includes("empty_or_short")
      &&lead.flagsJson.every(flag=>flag==="empty_or_short");
}
/** Writes a grant only for a valid invite and a saved normal consented signup. Caller holds Sheet write lease. */
export async function grantPrivateDemoResult(config:NonNullable<ReturnType<typeof activePrivateDemo>>,lead:Lead,ip:string,now=Date.now()){
  if(!lead.emailConsent||lead.unsubscribedAt||lead.deletedAt||lead.isSpam||lead.isSeed)return false;
  const normal=!lead.marketingPaused&&!lead.needsHumanReview&&["founding_tester","archetype_nurture","launch_updates","city_waitlist"].includes(lead.route);
  if(!normal&&!shortNoteResultOnly(lead))return false;
  const recipientHash=digest(lead.email.trim().toLowerCase());
  const ipHash=createHmac("sha256",config.secret).update(ip.trim()||"unknown").digest("hex");
  const key="mail_demo_activation_"+digest(config.id);
  const db=await ensureDbReady();
  const [old]=await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key,key)).limit(1);
  const recipients=(old?.valueJson.recipients??[]) as string[];
  const rate=(old?.valueJson.rate??[]) as Array<{hash:string,at:number}>;
  if(!Array.isArray(recipients)||!Array.isArray(rate)||recipients.length>=10||recipients.includes(recipientHash))return false;
  const recent=rate.filter(v=>typeof v.at==="number"&&now-v.at<60*60_000&&now>=v.at);
  if(recent.filter(v=>v.hash===ipHash).length>=3)return false;
  const ledger={recipients:[...recipients,recipientHash],rate:[...recent,{hash:ipHash,at:now}]};
  await db.insert(schema.systemConfig).values({key,valueJson:ledger}).onConflictDoUpdate({target:schema.systemConfig.key,set:{valueJson:ledger}});
  const grantKey="mail_demo_grant_"+lead.id, valueJson={activation_id:config.id,recipient_hash:recipientHash};
  await db.insert(schema.systemConfig).values({key:grantKey,valueJson}).onConflictDoUpdate({target:schema.systemConfig.key,set:{valueJson}});
  return true;
}
