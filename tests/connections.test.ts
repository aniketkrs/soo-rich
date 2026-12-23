import {it,expect,vi,afterEach} from "vitest";
import {POST,GET} from "@/app/api/connections/route";
import {disconnect,selection,apiRequest,chosen} from "@/lib/ai/cloud";
import {allJobs} from "@/lib/ai/providers";
import {runIntentRead} from "@/lib/ai/engine";
import {processLeadSubmission,getLeadFullByToken,retryLeadAi,buildLearningPayload} from "@/lib/services/pipeline";
import {ensureDbReady,schema} from "@/db";
const origin="http://127.0.0.1:3417";
const submit=(obj:object,site=origin)=>POST(new Request(origin+"/api/connections",{method:"POST",body:JSON.stringify(obj),headers:{host:"127.0.0.1:3417",origin:site,"content-type":"application/json","x-soo-settings":"1"}}));
const key="fixture-"+crypto.randomUUID();
const auth={action:"connect",provider:"gemini",key,model:"sample-model",consent:true};
const sample={intent_score:84,confidence:.88,reasons:['"evening"','"routine"'],archetype_detail:"Busy evening",buyer_signals:["wants_ritual"],best_first_product:"chocolate-fudge",best_product_reason:"Prefers cocoa",flags:[]};
const lead={name:"Fictional",email:"user@example.org",bedtime:"23:00",emailConsent:true,whatsappOptIn:false,quizAnswers:{},openAnswer:"I want an evening routine and I will try a gift box."};
const ping={ok:true,reason:"Connected"};
function gem(data:object|string){return Response.json({candidates:[{content:{parts:[{text:typeof data==="string"?data:JSON.stringify(data)}]}}]})}
afterEach(()=>{vi.unstubAllGlobals();disconnect()});
it("rejects cross-site settings, unsupported models and tests without consent",async()=>{
 const mock=vi.fn();vi.stubGlobal("fetch",mock);
 expect((await submit(auth,"https://other.invalid")).status).toBe(403);
 expect((await submit({...auth,consent:false})).status).toBe(400);
 expect((await submit({...auth,model:"https://untrusted.invalid/path"})).status).toBe(400);
 expect(mock).not.toHaveBeenCalled();
});
it("routes a consented lead through Gemini while keeping local approvals and redacting credentials",async()=>{
 const mock=vi.fn().mockImplementationOnce(async()=>gem(ping)).mockImplementation(async()=>gem(sample));
 vi.stubGlobal("fetch",mock);
 expect((await submit(auth)).status).toBe(200);
 expect(selection("intent",["gemini"])).toBe("ollama");
 expect((await submit({action:"save",consent:true,limit:40,allowance:.02,plan:{...allJobs("ollama"),intent:"gemini"}})).status).toBe(200);
 expect(selection("intent",["gemini"])).toBe("gemini");
 expect(selection("reply",["gemini"])).toBe("ollama");
 await processLeadSubmission(lead,{});
 await processLeadSubmission({...lead,email:"safe@example.org",openAnswer:"Severe nut allergy. I will buy.",cloudConsent:["gemini"]},{});
 expect(mock).toHaveBeenCalledTimes(1);
 const res=await processLeadSubmission({...lead,email:"new@example.org",cloudConsent:["gemini"]},{});
 expect(res.intent.intent_score).toBe(84);
 expect(mock).toHaveBeenCalledTimes(2);
 expect(mock.mock.calls[1][1].body).not.toContain("new@example.org");
 expect((await getLeadFullByToken(res.publicToken))?.audit[0].outputJson.provider).toBe("gemini:sample-model");
 expect(await (await GET(new Request(origin+"/api/connections",{headers:{"x-soo-founder":"1"}}))).text()).not.toContain(key);
 const db=await ensureDbReady();
 expect(JSON.stringify(await db.select().from(schema.auditLogs))).not.toContain(key);
 expect(JSON.stringify(await db.select().from(schema.systemConfig))).not.toContain(key);
 const history=await buildLearningPayload();
 await submit({action:"disconnect"});
 expect(chosen()).toEqual([]);
 expect((await buildLearningPayload()).feedbackExamples).toEqual(history.feedbackExamples);
},30000);
it("replaces the right pending draft when a delayed model changes the route",async()=>{
 const mock=vi.fn().mockImplementationOnce(async()=>gem(ping))
   .mockImplementationOnce(async()=>gem({...sample,intent_score:54}))
   .mockImplementation(async()=>gem(sample));
 vi.stubGlobal("fetch",mock);
 expect((await submit(auth)).ok).toBe(true);
 await submit({action:"save",consent:true,limit:40,allowance:.02,plan:allJobs("gemini")});
 const initial=await processLeadSubmission({...lead,email:"retry@example.org",cloudConsent:["gemini"]},{});
 expect(initial.routing.route).toBe("archetype_nurture");
 expect((await retryLeadAi(initial.id)).ok).toBe(true);
 const updated=await getLeadFullByToken(initial.publicToken);
 const drafts=updated?.messages.filter(m=>m.approvalStatus==="pending_approval");
 expect(drafts).toHaveLength(1);
 expect(drafts?.[0].body).toContain("Founding Community");
 expect(updated?.events.some(e=>e.eventType==="high_intent_alert")).toBe(true);
});
it("repairs malformed JSON once, marks fallback, and honours the call cap",async()=>{
 const mock=vi.fn().mockImplementationOnce(async()=>gem(ping)).mockImplementation(async()=>gem("bad JSON"));
 vi.stubGlobal("fetch",mock);expect((await submit(auth)).ok).toBe(true);
 const {used}=await (await GET(new Request(origin+"/api/connections",{headers:{"x-soo-founder":"1"}}))).json();
 await submit({action:"save",consent:true,limit:used+2,allowance:.02,plan:allJobs("gemini")});
 const input={note:lead.openAnswer,archetype:"overthinker" as const,sleepScore:60,underBudget:true,allowed:["gemini"]};
 const out=await runIntentRead(input);
 expect(out.meta.aiPending).toBe(true);
 expect(mock).toHaveBeenCalledTimes(3);
 await runIntentRead(input);
 expect(mock).toHaveBeenCalledTimes(3);
});
it("uses the expected structured output envelopes for direct APIs",async()=>{
 const mock=vi.fn().mockResolvedValueOnce(Response.json({output:[{type:"message",content:[{text:"{}"}]}]})).mockResolvedValueOnce(Response.json({content:[{type:"text",text:"{}"}]}));
 vi.stubGlobal("fetch",mock);
 for(const p of ["openai","anthropic"] as const){
   const out=await apiRequest(p,{secret:key,model:"fixture"},{system:"JSON",prompt:"check",format:{type:"object"}});
   expect(out.text).toBe("{}");
 }
 expect(mock.mock.calls[0][1].headers.Authorization).toBe("Bearer "+key);
 expect(mock.mock.calls[1][1].headers["x-api-key"]).toBe(key);
});
