import { describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { SHEET_TABLES, currentSheetDb, reserveSheetEmail, withSheetScope } from "@/db/sheets";
import { schema } from "@/db";
import { getSchedulerConfig, authorizedSchedulerRequest, makeSchedulerSignature } from "@/lib/services/scheduler-auth";
import { runScheduledNuggets } from "@/lib/services/scheduler";
import { POST } from "@/app/api/internal/scheduler/route";
import { proxy } from "@/proxy";
import { NextRequest } from "next/server";

function fakeSheet() {
  let revision=0,token:string|undefined;
  let tables=Object.fromEntries(SHEET_TABLES.map(n=>[n,[]])) as Record<string,Record<string,unknown>[]>;
  let lastCommit="";
  const call=async (data: Record<string,unknown>):Promise<Record<string,unknown>>=>{
    if(data.action==="read")return{ok:true,revision,tables:structuredClone(tables)};
    if(data.action==="acquire"){
      if(token)return{ok:false,code:"busy"};
      token="aaaaaaaa-0000-0000-0000-000000000001";
      return {ok:true,revision,tables:structuredClone(tables),token};
    }
    if(data.action==="release"){if(data.token===token)token=undefined;return{ok:true};}
    if(data.action==="commit"){
      if(data.commitId===lastCommit)return{ok:true,revision};
      if(data.token!==token||data.revision!==revision)return{ok:false,code:"conflict"};
      tables=structuredClone(data.tables as typeof tables);revision++;lastCommit=String(data.commitId);
      return{ok:true,revision};
    }
    throw Error("invalid");
  };
  return {call,rows:()=>tables};
}
const owner="owner@example.org";
const confirmedAt=new Date("2026-12-24T00:00:00.000Z");
const config={owner,secret:"a".repeat(64),notBefore:new Date("2026-12-23T23:59:00.000Z")};
const time=(mins:number)=>new Date(confirmedAt.getTime()+mins*60_000);
function fixture(){
  vi.stubEnv("SOO_DATABASE_MODE","sheets");
  const f=fakeSheet();
  const write=<T>(work:()=>Promise<T>)=>withSheetScope({write:true,transport:f.call},work);
  const sender=vi.fn(async (input:Parameters<NonNullable<Parameters<typeof runScheduledNuggets>[0]["sender"]>>[0])=>{
    expect(input.to).toBe(owner);
    expect(await reserveSheetEmail(input.to,input.subject,input.text)).toBe(true);
    return {deliveryStatus:"sent" as const,note:"synthetic receipt",providerMessageId:"qa-only"};
  });
  const seed=(overrides:Partial<typeof schema.leads.$inferInsert>={})=>write(async()=>{
    await currentSheetDb().insert(schema.leads).values({
      id:"lead1",name:"Synthetic owner",publicToken:"demo-token",referralCode:"qa-ref",email:owner,
      emailConsent:true,doubleOptInConfirmed:true,route:"archetype_nurture",bedtime:"23:00",isSeed:false,
      archetype:"overthinker",createdAt:time(-1),...overrides,
    });
    await currentSheetDb().insert(schema.events).values({leadId:"lead1",eventType:"double_opt_in_confirmed",detailJson:{nuggetHours:[8,12,13]},summary:"Synthetic confirmation",actor:"lead",createdAt:confirmedAt});
    await currentSheetDb().insert(schema.messages).values({id:"manual",leadId:"lead1",channel:"email",kind:"launch_day",body:"Manual review",approvalStatus:"pending_approval",deliveryStatus:"queued"});
  });
  return {f,write,sender,seed,tick:(mins:number)=>write(()=>runScheduledNuggets({config,now:time(mins),sender})),nuggets:()=>f.rows().messages.filter(m=>String(m.kind).startsWith("nugget_"))};
}
const env={SOO_SCHEDULER_MODE:"owner_demo",SOO_DATABASE_MODE:"sheets",SOO_SCHEDULER_OWNER_EMAIL:owner,EMAIL_ALLOWLIST:owner,SOO_SCHEDULER_SECRET:config.secret,SOO_SCHEDULER_NOT_BEFORE:config.notBefore.toISOString()};
describe("optional owner-only scheduler",()=>{
  it("requires owner scope, explicit activation, persistent backend and separate secret",()=>{
    expect(getSchedulerConfig(env)?.owner).toBe(owner);
    for(const o of [{SOO_SCHEDULER_MODE:""},{SOO_DATABASE_MODE:"pglite"},{EMAIL_ALLOWLIST:""},{EMAIL_ALLOWLIST:"other@example.org"},{SOO_SCHEDULER_SECRET:"bad"},{SOO_SHEET_SECRET:config.secret},{SOO_SCHEDULER_NOT_BEFORE:"tomorrow"}])
      expect(getSchedulerConfig({...env,...o})).toBeNull();
  });
  it("authenticates dedicated signed POST only, rejects stale/cross-site; route fails closed without configuration",async()=>{
    const now=confirmedAt.getTime(),ts=String(now),signature=makeSchedulerSignature(config.secret,ts);
    const req=(headers:Record<string,string>={},method="POST")=>new Request("https://soo-rich.vercel.app/api/internal/scheduler",{method,headers:{"x-soo-scheduler-time":ts,"x-soo-scheduler-signature":signature,...headers}});
    expect(authorizedSchedulerRequest(req(),config.secret,now)).toBe(true);
    expect(authorizedSchedulerRequest(req({origin:"https://evil.example"}),config.secret,now)).toBe(false);
    expect(authorizedSchedulerRequest(req({"sec-fetch-site":"same-origin"}),config.secret,now)).toBe(false);
    expect(authorizedSchedulerRequest(req({"x-soo-scheduler-signature":"b".repeat(64)}),config.secret,now)).toBe(false);
    expect(authorizedSchedulerRequest(req(),config.secret,now+120_001)).toBe(false);
    expect(authorizedSchedulerRequest(req({},"GET"),config.secret,now)).toBe(false);
    vi.stubEnv("SOO_SCHEDULER_MODE","");
    try { expect((await POST(req())).status).toBe(404); } finally {vi.unstubAllEnvs();}
  });
  it("only opens a narrow proxy path with machine headers",async()=>{
    vi.stubEnv("SOO_SCHEDULER_MODE","owner_demo");
    vi.stubEnv("VERCEL","1");
    const headers={host:"soo-rich.vercel.app","x-soo-scheduler-time":String(Date.now()),"x-soo-scheduler-signature":"a".repeat(64)};
    const request=(path:string,extra:Record<string,string>={})=>new NextRequest("https://soo-rich.vercel.app"+path,{method:"POST",headers:{...headers,...extra}});
    try {
      expect((await proxy(request("/api/internal/scheduler"))).status).toBe(200);
      expect((await proxy(request("/api/leads"))).status).toBe(403);
      expect((await proxy(request("/api/internal/scheduler",{"sec-fetch-site":"cross-site"}))).status).toBe(403);
    }finally{vi.unstubAllEnvs();}
  });
  it("queues three fixed owner rows after confirmation and automatically sends only due, capped, unique steps; custom approval untouched",async()=>{
    const f=fixture();
    try {
      await f.seed();
      expect(await f.tick(0)).toMatchObject({queued:3,attempted:0});
      expect(f.nuggets().map(m=>m.scheduled_for).sort()).toEqual([time(480),time(720),time(780)].map(v=>v.toISOString()));
      expect(await f.tick(479)).toMatchObject({sent:0,attempted:0});
      expect(await f.tick(480)).toMatchObject({sent:1,attempted:1});
      expect(await f.tick(719)).toMatchObject({sent:0,attempted:0});
      // Simulate a late trigger for step 2; step 3 waits at least one hour.
      expect(await f.tick(725)).toMatchObject({sent:1});
      expect(await f.tick(780)).toMatchObject({sent:0,attempted:0});
      expect(await f.tick(785)).toMatchObject({sent:1,done:true});
      expect(await f.tick(786)).toMatchObject({sent:0});
      expect(f.sender).toHaveBeenCalledTimes(3);
      expect(f.nuggets().filter(m=>m.delivery_status==="sent")).toHaveLength(3);
      expect(f.f.rows().messages.find(m=>m.id==="manual")?.approval_status).toBe("pending_approval");
    } finally {vi.unstubAllEnvs();}
  },120000);
  it("uses the two default offsets frozen by consent and does not enqueue a third",async()=>{
    const f=fixture();
    try{
      await f.seed();
      await f.write(async()=>{await currentSheetDb().update(schema.events).set({detailJson:{nuggetHours:[8,12]}}).where(eq(schema.events.leadId,"lead1"));});
      expect(await f.tick(480)).toMatchObject({queued:2,sent:1});
      expect(await f.tick(720)).toMatchObject({sent:1,done:true});
      expect(await f.tick(780)).toMatchObject({sent:0,done:true});
      expect(f.sender).toHaveBeenCalledTimes(2);
    }finally{vi.unstubAllEnvs();}
  },60000);
  it("STOP/opt-out stops already queued nuggets",async()=>{
    const f=fixture();
    try {
      await f.seed();
      await f.tick(480);
      await f.write(async()=>{await currentSheetDb().update(schema.leads).set({unsubscribedAt:time(483),marketingPaused:true,emailConsent:false}).where(eq(schema.leads.id,"lead1"));});
      expect(await f.tick(720)).toMatchObject({skipped:2,sent:0,done:true});
      expect(f.sender).toHaveBeenCalledTimes(1);
      expect(f.nuggets().filter(m=>m.delivery_status==="skipped_stopped")).toHaveLength(2);
    } finally {vi.unstubAllEnvs();}
  },60000);
  it("never sends to an unconsented, safety-flagged, seed or non-owner lead; respects sleep window",async()=>{
    const scenarios:Array<Partial<typeof schema.leads.$inferInsert>>=[
      {email:"non-owner@example.org"}, {doubleOptInConfirmed:false}, {emailConsent:false},
      {isSeed:true},{flagsJson:["nut_allergy"]},{needsHumanReview:true},{route:"city_waitlist"},{bedtime:"13:00"},
    ];
    try {
      for(const values of scenarios){
        const f=fixture();await f.seed(values);
        expect(await f.tick(480)).toMatchObject({attempted:0,sent:0});expect(f.sender).not.toHaveBeenCalled();
      }
      const f=fixture();await f.seed();
      expect(await f.write(()=>runScheduledNuggets({config:{...config,notBefore:time(1)},now:time(2),sender:f.sender}))).toMatchObject({queued:0,attempted:0});
    } finally{vi.unstubAllEnvs();}
  },120000);
  it("does not retry an uncertain provider outcome after a durable reservation",async()=>{
    const f=fixture();
    try {
      await f.seed();
      const uncertain=vi.fn(async(input:Parameters<NonNullable<Parameters<typeof runScheduledNuggets>[0]["sender"]>>[0])=>{
        await reserveSheetEmail(input.to,input.subject,input.text);
        throw Error("provider response uncertain");
      });
      await expect(f.write(()=>runScheduledNuggets({config,now:time(480),sender:uncertain}))).rejects.toThrow("uncertain");
      expect(f.nuggets().find(m=>m.kind==="nugget_1")?.delivery_status).toBe("sending");
      expect(await f.tick(481)).toMatchObject({attempted:0,sent:0});
      expect(f.nuggets().find(m=>m.kind==="nugget_1")?.delivery_status).toBe("failed");
      expect(f.sender).not.toHaveBeenCalled();
    }finally{vi.unstubAllEnvs();}
  },60000);
});
