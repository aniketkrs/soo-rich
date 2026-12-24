import {describe,it,expect,vi} from "vitest";
import {SHEET_TABLES,withSheetScope,currentSheetDb} from "@/db/sheets";
import {schema} from "@/db";
import {ownerMailAppAddress,permittedMailAppRecipient,allowedOwnerMailContent,sendEmail} from "@/lib/email/local";
import {retryOwnerResult} from "@/lib/services/owner-mail-retry";
import {POST} from "@/app/api/messages/[id]/retry-owner-demo/route";
const owner="owner@example.org",token="syntheticToken12";
const origin="https://soo-rich.vercel.app";
const links="\n\nYour sleep journey: "+origin+"/result/"+token+"\nUnsubscribe anytime: "+origin+"/unsubscribe/"+token;
const subject="Your Soo Rich archetype: Overthinker";
const resultBody="Your sleep check score: 55/100 (a quiz-based reflection, not a medical assessment).";
const flags={SOO_EMAIL_MODE:"apps_script_owner",SOO_DATABASE_MODE:"sheets",SOO_MAILAPP_OWNER_EMAIL:owner,EMAIL_ALLOWLIST:owner};
function fixture(){
 let rev=0, leased=false, tables=Object.fromEntries(SHEET_TABLES.map(n=>[n,[]])) as Record<string,Record<string,unknown>[]>;
 const calls:Record<string,unknown>[]=[];
 const transport=async (d:Record<string,unknown>):Promise<Record<string,unknown>>=>{
  if(d.action==="acquire"){if(leased)return {ok:false,code:"busy"};leased=true;return {ok:true,token:"aaaaaaaa-0000-0000-0000-000000000001",revision:rev,tables:structuredClone(tables)};}
  if(d.action==="commit"){expect(d.revision).toBe(rev);tables=structuredClone(d.tables as typeof tables);return{ok:true,revision:++rev};}
  if(d.action==="release"){leased=false;return{ok:true};}
  if(d.action==="send_owner_demo_email"){expect(d.revision).toBe(rev);expect(tables.system_config.some(r=>r.key==="mail_fence_"+d.attemptId)).toBe(true);expect(d.to).toBe(owner);calls.push(d);return{ok:true,accepted:true};}
  throw Error("unexpected action");
 };
 return{calls,write:<T>(work:()=>Promise<T>)=>withSheetScope({write:true,transport},work),rows:()=>tables};
}
describe("explicit owner MailApp mode",()=>{
 it("fails closed unless exact owner allowlist and Sheet mode; only canonical approved result/nugget content",()=>{
  expect(ownerMailAppAddress(flags)).toBe(owner);
  for(const override of [{SOO_EMAIL_MODE:"brevo"},{SOO_DATABASE_MODE:"pglite"},{EMAIL_ALLOWLIST:"other@example.org"},{SOO_MAILAPP_OWNER_EMAIL:""}])expect(ownerMailAppAddress({...flags,...override})).toBeNull();
  const founder="reviewer@example.org",both={...flags,EMAIL_ALLOWLIST:owner+","+founder,SOO_MAILAPP_ALLOWED_EMAILS:owner+","+founder};
  expect(permittedMailAppRecipient(founder,subject,both)).toBe(true);
  expect(permittedMailAppRecipient(founder,"Your evening nugget 1",both)).toBe(false);
  expect(permittedMailAppRecipient(founder,"Owner demo retry: "+subject,both)).toBe(false);
  expect(ownerMailAppAddress({...both,SOO_MAILAPP_ALLOWED_EMAILS:owner+","+founder+",third@example.org"})).toBeNull();
  expect(ownerMailAppAddress({...both,EMAIL_ALLOWLIST:owner})).toBeNull();
  expect(allowedOwnerMailContent(subject,resultBody+links)).toBe(true);
  expect(allowedOwnerMailContent("Arbitrary ad",resultBody+links)).toBe(false);
  expect(allowedOwnerMailContent(subject,resultBody+links+" https://evil.example/x")).toBe(false);
 });
 it("uses only signed transport after durable fence, owner-only and no duplicate attempt",async()=>{
  for(const [k,v] of Object.entries(flags))vi.stubEnv(k,v);
  vi.stubEnv("NODE_ENV","production");
  try{
   const f=fixture();
   const input={to:owner,subject,text:resultBody+links};
   expect((await f.write(()=>sendEmail({...input,to:"other@example.org"}))).deliveryStatus).toBe("preview_only");
   expect((await f.write(()=>sendEmail(input))).deliveryStatus).toBe("sent");
   expect((await f.write(()=>sendEmail(input))).deliveryStatus).toBe("preview_only");
   expect(f.calls).toHaveLength(1);
  }finally{vi.unstubAllEnvs();}
 },60000);
 it("explicit founder-only replay creates a distinct recorded message; never retries twice",async()=>{
  for(const [k,v] of Object.entries(flags))vi.stubEnv(k,v);
  vi.stubEnv("NODE_ENV","production");
  const ctx={params:Promise.resolve({id:"old"})};
  try{
   expect((await POST(new Request("https://admin-soo-rich.vercel.app",{method:"POST",body:JSON.stringify({confirm:"RETRY_OWNER_DEMO_EMAIL"})}),ctx)).status).toBe(401);
   expect((await POST(new Request("https://admin-soo-rich.vercel.app",{method:"POST",headers:{"x-soo-founder":"1"},body:"{}"}),ctx)).status).toBe(400);
   const f=fixture();
   await f.write(async()=>{const db=currentSheetDb();await db.insert(schema.leads).values({id:"owner",name:"QA",email:owner,publicToken:token,referralCode:"qa123",emailConsent:true,route:"archetype_nurture"});await db.insert(schema.messages).values({id:"old",leadId:"owner",channel:"email",kind:"result_email",subject,body:resultBody,approvalStatus:"auto_sent",deliveryStatus:"preview_only",deliveryNote:"Brevo could not be reached. Preview saved only."});});
   expect(await f.write(()=>retryOwnerResult({messageId:"old"}))).toMatchObject({ok:true,deliveryStatus:"sent"});
   expect(await f.write(()=>retryOwnerResult({messageId:"old"}))).toMatchObject({ok:false});
   expect(f.calls).toHaveLength(1);
   expect(f.calls[0].subject).toContain("Owner demo retry:");
   expect(f.rows().messages.find(m=>m.id==="old")?.delivery_status).toBe("preview_only");
   expect(f.rows().messages.find(m=>String(m.id).startsWith("owner_retry_"))?.delivery_status).toBe("sent");
  }finally{vi.unstubAllEnvs();}
 },60000);
});
