import { describe,it,expect,vi } from "vitest";
import { SHEET_TABLES, withSheetScope, currentSheetDb } from "@/db/sheets";
import { schema } from "@/db";
import { verifiedDemoInvite, grantDemoResult } from "@/lib/services/private-mail-demo";
import { sendEmail } from "@/lib/email/local";
import { eq } from "drizzle-orm";
import { processLeadSubmission } from "@/lib/services/pipeline";
const owner="owner@example.org",recipient="demo-user@example.org",token="syntheticToken1234";
const activation="private_activation_123",secret="a".repeat(64);
const env={SOO_EMAIL_MODE:"apps_script_owner",SOO_DATABASE_MODE:"sheets",SOO_MAILAPP_OWNER_EMAIL:owner,EMAIL_ALLOWLIST:owner,SOO_MAILAPP_ACTIVATION_ID:activation,SOO_MAILAPP_DEMO_SECRET:secret,APP_URL:"https://soo-rich.vercel.app"};
const input={to:recipient,subject:"Your Soo Rich archetype: Overthinker",text:"Your sleep check score: 55/100\nYour sleep journey: https://soo-rich.vercel.app/result/"+token+"\nUnsubscribe anytime: https://soo-rich.vercel.app/unsubscribe/"+token};
function fixture(){
 let rev=0, tables=Object.fromEntries(SHEET_TABLES.map(n=>[n,[]])) as Record<string,Record<string,unknown>[]>, attempts:Record<string,unknown>[]=[];
 const transport=async (d:Record<string,unknown>):Promise<Record<string,unknown>>=>{
  if(d.action==="acquire")return {ok:true,token:"aaaaaaaa-0000-0000-0000-000000000001",revision:rev,tables:structuredClone(tables)};
  if(d.action==="commit"){expect(d.revision).toBe(rev);tables=structuredClone(d.tables as typeof tables);return{ok:true,revision:++rev};}
  if(d.action==="release")return{ok:true};
  if(d.action==="send_owner_demo_email"){expect(d.activationId).toBe(activation);expect(tables.system_config.some(r=>r.key==="mail_fence_"+d.attemptId)).toBe(true);expect(tables.system_config.some(r=>String(r.key).startsWith("mail_demo_grant_"))).toBe(true);attempts.push(d);return{ok:true,accepted:true};}
  throw Error("unexpected action");
 };
 return {attempts,write:<T>(work:()=>Promise<T>)=>withSheetScope({write:true,transport},work),rows:()=>tables};
}
describe("bounded private mail demo link",()=>{
 it("private capability must match exact activation and separate secret",()=>{
  expect(verifiedDemoInvite(secret,env)?.id).toBe(activation);
  expect(verifiedDemoInvite("b".repeat(64),env)).toBeNull();
  expect(verifiedDemoInvite(secret,{...env,SOO_SHEET_SECRET:secret})).toBeNull();
  expect(verifiedDemoInvite(secret,{...env,SOO_MAILAPP_ACTIVATION_ID:"bad"})).toBeNull();
 });
 it("requires invite grant, reserves once per recipient, allows one exact consented dynamic scorecard",async()=>{
  for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);vi.stubEnv("NODE_ENV","production");
  try{
   const f=fixture();
   expect((await f.write(()=>sendEmail(input))).deliveryStatus).toBe("preview_only");
   expect((await f.write(()=>sendEmail({...input,to:owner}))).deliveryStatus).toBe("preview_only");
   await f.write(async()=>{const db=currentSheetDb();await db.insert(schema.leads).values({id:"owner",name:"Synthetic recipient",email:recipient,publicToken:token,referralCode:"qa-demo",emailConsent:true,route:"archetype_nurture"});const [lead]=await db.select().from(schema.leads).where(eq(schema.leads.id,"owner"));expect(await grantDemoResult(verifiedDemoInvite(secret)!,lead,"qa-ip")).toBe(true);expect(await grantDemoResult(verifiedDemoInvite(secret)!,lead,"qa-ip")).toBe(false);expect((await sendEmail({...input,demoActivationId:activation})).deliveryStatus).toBe("sent");});
   expect(f.attempts).toHaveLength(1);
   expect((await f.write(()=>sendEmail({...input,demoActivationId:activation}))).deliveryStatus).toBe("preview_only");
   expect(f.attempts).toHaveLength(1);
   expect(JSON.stringify(f.rows())).not.toContain(secret);
  }finally{vi.unstubAllEnvs();}
 },60000);
 it("public signup still previews, but exact invite on a real saved consented quiz yields one transport action",async()=>{
  for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);vi.stubEnv("NODE_ENV","production");
  try{
    const f=fixture(),base={name:"Synthetic quiz",email:"private-invite@example.org",city:"Gurugram",pincode:"122001",bedtime:"23:00",emailConsent:true,whatsappOptIn:false,openAnswer:"I keep replaying work conversations when I close my eyes and want a simple evening ritual. I would try the fudge.",quizAnswers:{last_hour:"racing_thoughts",wake_up:"fine_but_late",wind_down_taste:"fudge",consistency:"sometimes",screen_cutoff:"30m_before"},cloudConsent:[]};
    await f.write(()=>processLeadSubmission({...base,email:"no-invite@example.org"},{origin:"https://soo-rich.vercel.app",ip:"test-public"}));
    expect(f.attempts).toHaveLength(0);
    await f.write(()=>processLeadSubmission({...base,demoInvite:secret},{origin:"https://soo-rich.vercel.app",ip:"test-private"}));
    if(!f.attempts.length)console.log("Synthetic route diagnostics",f.rows().leads.filter(r=>r.email===base.email).map(r=>({route:r.route,paused:r.marketing_paused,review:r.needs_human_review,score:r.sleep_score})),f.rows().messages.filter(r=>r.kind==="result_email").slice(-2).map(r=>({status:r.delivery_status,note:r.delivery_note,subject:r.subject})),f.rows().system_config.filter(r=>String(r.key).startsWith("mail_demo_grant_")).length);
    expect(f.attempts).toHaveLength(1);
    expect(f.attempts[0].to).toBe(base.email);
    expect(String(f.attempts[0].text)).toContain("55/100");
    expect(JSON.stringify(f.rows())).not.toContain(secret);
  }finally{vi.unstubAllEnvs();}
 },60000);
 it("an empty-note invite signup with a skewed clock gets the full scorecard; real bot signals remain blocked",async()=>{
  for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);vi.stubEnv("NODE_ENV","production");
  try{
   const f=fixture(),base={name:"Synthetic short note",email:"short-note@example.org",city:"Gurugram",pincode:"122001",bedtime:"23:00",emailConsent:true,whatsappOptIn:false,openAnswer:"",quizAnswers:{last_hour:"racing_thoughts",wake_up:"fine_but_late",wind_down_taste:"fudge",consistency:"sometimes",screen_cutoff:"30m_before"},cloudConsent:[],demoInvite:secret};
   await f.write(()=>processLeadSubmission({...base,formLoadedAt:Date.now()+300000},{origin:"https://soo-rich.vercel.app",ip:"test-legacy-clock"}));
   const saved=f.rows().leads.find(r=>r.email===base.email)!;
   expect(saved.route).toBe("launch_updates");
   expect(saved.is_spam).toBe(false);
   expect(saved.marketing_paused).toBe(false);
   expect(f.attempts).toHaveLength(1);
   expect(f.attempts[0].subject).toMatch(/^Your Soo Rich archetype: /);
   expect(String(f.attempts[0].text)).toContain("55/100");
   for(const part of ["waitlist signup is saved","A small thing to try tonight:","/result/","/confirm/","/unsubscribe/","not a medical assessment"])expect(String(f.attempts[0].text)).toContain(part);
   expect(f.rows().messages.filter(r=>r.lead_id===saved.id&&r.kind==="launch_day")).toHaveLength(0);
   await f.write(()=>processLeadSubmission({...base,email:"bot@example.org",website:"filled-trap",formElapsedMs:5000},{origin:"https://soo-rich.vercel.app",ip:"test-bot"}));
   expect(f.attempts).toHaveLength(1);
   const blocked=f.rows().leads.find(r=>r.email==="bot@example.org")!;
   expect(blocked.route).toBe("blocked_spam");
   expect(f.rows().audit_logs.find(r=>r.lead_id===blocked.id)?.output_json).toMatchObject({antiAbuseReasons:["honeypot_nonempty"]});
   await f.write(()=>processLeadSubmission({...base,email:"instant@example.org",formElapsedMs:25},{origin:"https://soo-rich.vercel.app",ip:"test-instant"}));
   expect(f.rows().leads.find(r=>r.email==="instant@example.org")?.route).toBe("blocked_spam");
   expect(f.attempts).toHaveLength(1);
  }finally{vi.unstubAllEnvs();}
 },60000);
 it("limits unique recipients per IP and activation, and rejects unconsented records",async()=>{
  for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);
  try{
   const f=fixture();
   await f.write(async()=>{const db=currentSheetDb(),cfg=verifiedDemoInvite(secret)!;
    for(let i=0;i<12;i++){await db.insert(schema.leads).values({id:"lead"+i,name:"Synthetic",email:"test"+i+"@example.org",publicToken:"token"+i,referralCode:"ref"+i,emailConsent:i!==11,route:"archetype_nurture"});const [lead]=await db.select().from(schema.leads).where(eq(schema.leads.id,"lead"+i));const ip=i<4?"same-ip":"other-"+i;
      expect(await grantDemoResult(cfg,lead,ip,{now:10000})).toBe(i!==3&&i!==11);}
   });
   expect(f.rows().system_config.filter(r=>String(r.key).startsWith("mail_demo_grant_"))).toHaveLength(10);
  }finally{vi.unstubAllEnvs();}
 },60000);
});
