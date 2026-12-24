import { expect, it } from 'vitest';
import { GET as list, POST as submit } from '@/app/api/leads/route';
import { GET as image } from '@/app/api/card/[token]/route';
import { getLiveMetrics, getLeadFullByToken } from '@/lib/services/pipeline';
import { QUIZ_QUESTIONS } from '@/lib/domain/catalog';
import { writeFileSync } from 'node:fs';
const origin="http://127.0.0.1:3417";
const data={name:"Kanav",email:"sample@example.org",city:"Gurugram",pincode:"122001",bedtime:"23:20",emailConsent:true,whatsappOptIn:false,openAnswer:"I have tried melatonin gummies and pay for wellness, I want a bedtime ritual. I will try the fudge and buy it.",quizAnswers:Object.fromEntries(QUIZ_QUESTIONS.map(q=>[q.id,q.options[0].value]))};
export async function join(extra={}) {
 const response=await submit(new Request(origin+"/api/leads",{method:"POST",body:JSON.stringify({...data,...extra})}));
 expect(response.status).toBe(201);
 return await response.json();
}
it("signs up, creates a local welcome, appears on the dashboard and renders both PNGs",async()=>{
 const stats=await getLiveMetrics();
 expect(stats.seedLeads).toBe(120);
 const start=Date.now();
 const {publicToken:token}=await join();
 const result=await getLeadFullByToken(token);
 const resultEmail = result?.messages.find(m=>m.kind==="result_email");
 expect(resultEmail?.deliveryStatus).toBe("preview_only");
 expect(resultEmail?.body).toContain("concept waitlist signup is saved");
 expect(resultEmail?.body).toContain(`Your sleep check score: ${result?.lead.sleepScore}/100`);
 const feed=await (await list(new Request(origin+"/api/leads"))).json();
 expect(feed.leads[0].name).toBe("Kanav");
 console.log("Warm sign-up through dashboard read",Date.now()-start,"ms");
 for(const wide of [true,false]){
 const res=await image(new Request(origin+"/api/card/"+token+(wide?"?wide=1":"")),{params:Promise.resolve({token})});
 const bytes=Buffer.from(await res.arrayBuffer());
 expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual(wide?[1200,630]:[1080,1350]);
 if(process.env.QA_CARDS) writeFileSync("/tmp/soo-"+wide+".png",bytes);
 }
},30000);
import {processLeadSubmission as submitLocal, deleteLeadDataDPDP,applyFounderMessageDecision as decide} from "@/lib/services/pipeline";
import {ensureDbReady,schema} from "@/db";
import {eq} from "drizzle-orm";
import { POST as complete } from "@/app/api/completion/route";
import { POST as opened } from "@/app/api/open/[id]/route";
it("counts completion separately, credits a friend once and honours consent, edits and erasure",async()=>{
 const db=await ensureDbReady();
 const before=await getLiveMetrics();
 await complete();
 expect((await getLiveMetrics()).quizCompletions).toBe(before.quizCompletions+1);
 const user=await submitLocal({...data,phone:"9876123457"},{});
 expect(user.merged).toBe(true);
 const userData=(await getLeadFullByToken(user.publicToken))!;
 const m=userData.messages.find(m=>m.approvalStatus==="pending_approval")!;
 const welcome=userData.messages.find(m=>m.kind==="result_email")!;
 await opened(new Request(origin),{params:Promise.resolve({id:welcome.id})});
 expect((await getLiveMetrics()).emailsOpened).toBe(before.emailsOpened+1);
 expect((await decide({messageId:m.id,decision:"approved"})).ok).toBe(false);
 await db.update(schema.leads).set({doubleOptInConfirmed:true}).where(eq(schema.leads.id,user.id));
 expect((await decide({messageId:m.id,decision:"edited_approved",editedBody:"We guarantee sleep."})).ok).toBe(false);
 expect((await decide({messageId:m.id,decision:"approved",reason:"Clear and kind"})).ok).toBe(true);
 const ref={...data,email:"friend@example.org",referredByCode:userData.lead.referralCode};
 await submitLocal(ref,{});await submitLocal(ref,{});
 expect((await getLeadFullByToken(user.publicToken))?.lead.waitlistPosition).toBe(userData.lead.waitlistPosition-5);
 expect((await submitLocal({...data,phone:"+919876123457",email:"change@example.org"},{})).id).toBe(user.id);
 await deleteLeadDataDPDP(user.id);
 expect(await getLeadFullByToken(user.publicToken)).toBeNull();
 for(const t of [schema.auditLogs,schema.events,schema.messages,schema.replies])expect(await db.select().from(t).where(eq(t.leadId,user.id))).toHaveLength(0);
 expect(await db.select().from(schema.feedbackExamples).where(eq(schema.feedbackExamples.id,"fb_"+m.id))).toHaveLength(0);
});
import {fastForwardLead,processLeadReply,buildLearningPayload} from "@/lib/services/pipeline";
import {POST as evaluate} from "@/app/api/learning/eval/route";
import {POST as activate} from "@/app/api/learning/prompts/activate/route";
it("simulates an ordered journey with safety stops, review, inventory and one STOP confirmation",async()=>{
 const db=await ensureDbReady();
 const user=await submitLocal({...data,email:"journey@example.org",bedtime:"00:20"},{});
 const leadId=user.id;
 const jump=(stage:"launch_day"|"night_2"|"week_1"|"reorder")=>fastForwardLead({leadId,stage,outOfStock:true});
 expect((await jump("launch_day")).ok).toBe(false);
 await db.update(schema.leads).set({doubleOptInConfirmed:true,becameBuyer:true}).where(eq(schema.leads.id,leadId));
 for(const stage of ["launch_day","night_2","week_1","reorder"] as const)expect((await jump(stage)).ok).toBe(true);
 const result=(await getLeadFullByToken(user.publicToken))!;
 expect(result.messages.find(m=>m.kind==="back_in_stock")?.approvalStatus).toBe("pending_approval");
 const night=result.messages.find(m=>m.kind==="night_2");
 if(night)expect(night.scheduledFor).toBe("23:35 IST");
 else expect(result.events.some(e=>e.eventType==="holdout")).toBe(true);
 for(const text of ["Delivery is late","band karo","STOP"])await processLeadReply({leadId,text});
 const stopped=(await getLeadFullByToken(user.publicToken))!;
 expect(stopped.messages.filter(m=>m.kind==="stop_confirm")).toHaveLength(1);
 expect(stopped.lead.marketingPaused).toBe(true);
 expect(stopped.replies[2].isDeliveryDelay).toBe(true);
 expect((await jump("night_2")).ok).toBe(false);
});
it("separates simulated history from fallback benchmarks and gates prompt changes",async()=>{
 const learning=await buildLearningPayload();
 expect(learning.evalCaseCount).toBe(60);expect(learning.bandits).toHaveLength(6);
 const result=await (await evaluate(new Request(origin,{method:"POST",body:JSON.stringify({candidate:"Score genuine interest in a regular ritual using direct quotes."})}))).json();
 expect(result.summary.total).toBe(60);expect(result.measured).toBe(false);
 const response=await activate(new Request(origin,{method:"POST",body:JSON.stringify({promptId:"pv-intent-v4",rollback:true})}));
 expect(response.ok).toBe(false);
});
import {GET as stream} from "@/app/api/stream/route";
import {GET as inbox} from "@/app/api/inbox/[id]/route";
import {buildWeeklyDigest} from "@/lib/services/pipeline";
it("streams the dashboard event and provides a local HTML email with functioning consent URLs",async()=>{
 const controller=new AbortController();
 try{
   const feed=await stream(new Request(origin+"/api/stream",{signal:controller.signal}));
   const reader=feed.body!.getReader();
   await reader.read();
   const {publicToken}=await submitLocal({...data,email:"stream@example.org",name:"Local test"},{});
   const msg=(await getLeadFullByToken(publicToken))!.messages.find(m=>m.kind==="result_email")!;
   const html=await (await inbox(new Request(origin),{params:Promise.resolve({id:msg.id})})).text();
   expect(html).toContain("/confirm/"+publicToken);expect(html).toContain("/unsubscribe/"+publicToken);
   expect(new TextDecoder().decode((await reader.read()).value)).toContain("Local test just joined");
 }finally{controller.abort()}
},12000);
it("summarises seven days with labelled sources and exactly three experiments",async()=>{
 const digest=await buildWeeklyDigest(true);
 expect(digest.nextWeekExperiments).toHaveLength(3);
 expect(digest.seedCount).toBeLessThan(120);
 expect(digest.localCount).toBeGreaterThan(0);
});
