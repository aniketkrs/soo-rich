import { describe, expect, it, vi } from "vitest";
import {createHmac} from "node:crypto";
import {SHEET_TABLES,sheetConfig,signedEnvelope,withSheetScope,reserveSheetEmail,currentSheetDb} from "@/db/sheets";
import { schema } from "@/db";
import { GET as list, POST as submit } from "@/app/api/leads/route";
import { GET as getMe, DELETE as forget } from "@/app/api/me/[token]/route";
import { POST as reply } from "@/app/api/me/[token]/reply/route";
import { POST as complete } from "@/app/api/completion/route";
import {eq} from "drizzle-orm";
function fakeSheet(){
 let revision=0,token:string|undefined,tables=Object.fromEntries(SHEET_TABLES.map(n=>[n,[]]));
 let lastCommit="";
 let failCommit=false;
 const call=async (data: Record<string,unknown>):Promise<Record<string,unknown>>=>{
  if(data.action==="read")return{ok:true,revision,tables:structuredClone(tables)};
  if(data.action==="acquire"){if(token)return{ok:false,code:"busy"};token="abcdefgh".replace(/g|h/g,"a")+"-0000-0000-0000-000000000001";return {ok:true,revision,tables:structuredClone(tables),token};}
  if(data.action==="release"){if(data.token===token)token=undefined;return{ok:true};}
  if(data.action==="commit"){
   if(data.commitId===lastCommit)return{ok:true,revision};
   if(data.token!==token||data.revision!==revision)return{ok:false,code:"conflict"};
   if(failCommit)return{ok:false,code:"storage_error"};
   tables=structuredClone(data.tables as typeof tables);revision++;lastCommit=String(data.commitId);
   return{ok:true,revision};
  }
  throw Error("invalid");
 };
 return {call,rows:()=>tables,fail:()=>{failCommit=true}};
}
const origin="https://soo-rich.example";
const base={name:"Synthetic QA",email:"sheet-qa@example.org",city:"Gurugram",pincode:"122001",bedtime:"23:00",emailConsent:true,whatsappOptIn:false,openAnswer:"I keep replaying work conversations when I close my eyes.",quizAnswers:{last_hour:"racing_thoughts"}};
describe("private Sheet mode",()=>{
 it("requires explicit server credentials; signs the complete timestamped payload without leaking the secret",()=>{
  expect(()=>sheetConfig({SOO_SHEET_WEBHOOK_URL:"https://malicious.example/",SOO_SHEET_SECRET:"a".repeat(64)})).toThrow("configuration");
  const secret="a".repeat(64),env=signedEnvelope(secret,{action:"read"},123);
  expect(env.signature).toBe(createHmac("sha256",secret).update(env.payload).digest("hex"));
  expect(env.payload).not.toContain(secret);
 });
 it("saves via user POST and reads from a fresh founder/user instance, then persists consent, STOP and removal",async()=>{
  vi.stubEnv("SOO_DATABASE_MODE","sheets");
  try{
   const f=fakeSheet();
   const write=<T>(work:()=>Promise<T>)=>withSheetScope({write:true,transport:f.call},work);
   const read=<T>(work:()=>Promise<T>)=>withSheetScope({write:false,transport:f.call},work);
   const response=await write(()=>submit(new Request(origin+"/api/leads",{method:"POST",body:JSON.stringify(base)})));
   expect(response.status).toBe(201);const {publicToken:token,me}=await response.json();
   expect(me).not.toHaveProperty("intentScore");
   const lead=(f.rows().leads as Array<Record<string,unknown>>).find(r=>r.email===base.email)!;
   expect(lead.intent_score).toBeTypeOf("number");
   const founder=await read(()=>list(new Request(origin+"/api/leads?filter=real&q=sheet-qa")));
   expect((await founder.json()).leads[0].name).toBe(base.name);
   const ctx={params:Promise.resolve({token})};
   const user=await read(()=>getMe(new Request(origin),ctx));
   expect((await user.json()).firstName).toBe("Synthetic");
   await write(async()=>{await currentSheetDb().update(schema.leads).set({doubleOptInConfirmed:true}).where(eq(schema.leads.publicToken,token));});
   expect((await read(async()=> (await currentSheetDb().select().from(schema.leads).where(eq(schema.leads.publicToken,token)))[0])).doubleOptInConfirmed).toBe(true);
   const stopped=await write(()=>reply(new Request(origin,{method:"POST",body:JSON.stringify({text:"STOP, band karo"})}),ctx));
   expect((await stopped.json()).optedOut).toBe(true);
   expect((await write(()=>forget(new Request(origin),ctx))).status).toBe(200);
   expect((await read(()=>getMe(new Request(origin),ctx))).status).toBe(404);
  }finally{vi.unstubAllEnvs();}
 },120000);
 it("fences actual email after durable commit, stops on unavailable storage and rejects duplicates",async()=>{
  vi.stubEnv("SOO_DATABASE_MODE","sheets");
  try{
   const f=fakeSheet(),write=<T>(work:()=>Promise<T>)=>withSheetScope({write:true,transport:f.call},work);
   expect(await write(()=>reserveSheetEmail("foo@example.org","subject","body"))).toBe(true);
   expect(await write(()=>reserveSheetEmail("foo@example.org","subject","body"))).toBe(false);
   f.fail();
   await expect(write(()=>reserveSheetEmail("foo@example.org","subject2","body"))).rejects.toThrow("write conflict");
  }finally{vi.unstubAllEnvs();}
 },60000);
});
