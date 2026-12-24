import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { ensureDbReady,schema } from "@/db";
import { checkClaimsByRules, SAFETY_FLAGS, type FlagCode } from "@/lib/domain/rules";
import { ownerMailAppAddress, sendEmail, allowedOwnerMailContent } from "@/lib/email/local";

const CANONICAL="https://soo-rich.vercel.app";
type Options={messageId:string;sender?:typeof sendEmail};
export async function retryOwnerResult({messageId,sender=sendEmail}:Options){
  const owner=ownerMailAppAddress();
  if(!owner)return {ok:false,reason:"Owner MailApp demo is off."};
  const db=await ensureDbReady();
  const [msg]=await db.select().from(schema.messages).where(eq(schema.messages.id,messageId)).limit(1);
  if(!msg||msg.isSeed||msg.kind!=="result_email"||msg.channel!=="email"||!["preview_only","failed"].includes(msg.deliveryStatus)
      ||msg.deliveryNote!=="Brevo could not be reached. Preview saved only."||msg.providerMessageId||!msg.claimCheckPassed)
    return {ok:false,reason:"Only an earlier uncertain Brevo result preview is eligible."};
  const [lead]=await db.select().from(schema.leads).where(eq(schema.leads.id,msg.leadId)).limit(1);
  if(!lead||lead.email.toLowerCase()!==owner||lead.isSeed||lead.isSpam||lead.marketingPaused||lead.unsubscribedAt||lead.deletedAt||!lead.emailConsent||lead.needsHumanReview
      ||!["founding_tester","archetype_nurture","launch_updates"].includes(lead.route)
      ||lead.flagsJson.some(f=>SAFETY_FLAGS.has(f as FlagCode)||["stop_request","abusive_text","prompt_injection","bot_burst"].includes(f)))
    return {ok:false,reason:"Lead does not qualify for safe owner-only retry."};
  if(!msg.body.includes("Your sleep check score:")||!checkClaimsByRules(msg.body).passed)return {ok:false,reason:"Saved scorecard did not pass validation."};
  const retryId="owner_retry_"+createHash("sha256").update(messageId).digest("hex");
  const [prior]=await db.select().from(schema.messages).where(eq(schema.messages.id,retryId)).limit(1);
  if(prior)return {ok:false,reason:"A separate labeled retry has already been attempted; no duplicate."};
  const journey=CANONICAL+"/result/"+lead.publicToken,unsub=CANONICAL+"/unsubscribe/"+lead.publicToken,confirm=CANONICAL+"/confirm/"+lead.publicToken;
  const subject="Owner demo retry: "+msg.subject;
  const body="Owner-only demonstration resend of the previous result.\n\n"+msg.body;
  const text=body+"\n\nYour sleep journey & shareable card: "+journey+"\nConfirm email updates (double opt-in): "+confirm+"\nUnsubscribe anytime: "+unsub;
  if(!allowedOwnerMailContent(subject,text))return {ok:false,reason:"Saved email is not an allowed owner scorecard."};
  await db.insert(schema.messages).values({id:retryId,leadId:lead.id,kind:"result_email",channel:"email",subject,body,approvalStatus:"auto_approved",deliveryStatus:"sending",deliveryNote:"Explicit owner-approved demonstration retry; no automatic retries.",claimCheckPassed:true,claimCheckReason:"Validated original scorecard.",isSeed:false});
  // sendEmail commits this distinct retry record and its mail fence before contacting MailApp.
  const result=await sender({to:owner,subject,text,confirmUrl:confirm,unsubscribeUrl:unsub,journeyUrl:journey});
  await db.update(schema.messages).set({approvalStatus:"auto_sent",deliveryStatus:result.deliveryStatus,deliveryNote:result.note,providerMessageId:result.providerMessageId??null,sentAt:new Date()}).where(eq(schema.messages.id,retryId));
  await db.insert(schema.events).values({leadId:lead.id,eventType:"owner_demo_email_retry",actor:"human",summary:"Explicit labeled owner-only result retry attempted.",detailJson:{deliveryStatus:result.deliveryStatus}});
  return {ok:true,deliveryStatus:result.deliveryStatus,note:result.note};
}
