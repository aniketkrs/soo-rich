import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac, randomUUID, createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { BOOTSTRAP_SQL_STATEMENTS } from "./bootstrap-sql";

export const SHEET_TABLES = ["leads","messages","replies","events","audit_logs","feedback_examples","prompt_versions","eval_cases","experiments","system_config","daily_ai_spend"] as const;
type Tables = Record<typeof SHEET_TABLES[number], Record<string, unknown>[]>;
type Snapshot = { revision: number; tables: Tables; token?: string };
type Ctx = { client: PGlite; db: PgliteDatabase<typeof schema>; snapshot: Snapshot; write: boolean };
const requests = new AsyncLocalStorage<Ctx>();
export function sheetsEnabled() {
  const mode = process.env.SOO_DATABASE_MODE?.trim() || "pglite";
  if (mode !== "sheets" && mode !== "pglite") throw Error("Invalid demo storage mode.");
  return mode === "sheets";
}
export function currentSheetDb() {
  const ctx = requests.getStore();
  if (!ctx) throw Error("Shared sheet requires an isolated request context.");
  return ctx.db;
}
export function sheetConfig(env: Record<string,string|undefined> = process.env) {
  const url = env.SOO_SHEET_WEBHOOK_URL || "", secret = env.SOO_SHEET_SECRET || "";
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url) || !/^[0-9a-f]{64}$/.test(secret)) throw Error("Shared sheet storage configuration is incomplete.");
  return {url,secret};
}
export function signedEnvelope(secret: string, data: Record<string, unknown>, at=Date.now(), nonce=randomUUID()) {
  const payload=JSON.stringify({...data,at,nonce});
  return {payload,signature:createHmac("sha256",secret).update(payload).digest("hex")};
}
type Transport = (data: Record<string, unknown>) => Promise<Record<string, unknown>>;
const transport: Transport = async data => {
  const {url,secret}=sheetConfig();
  const body=JSON.stringify(signedEnvelope(secret,data));
  if(Buffer.byteLength(body)>2_900_000)throw Error("Shared sheet demo capacity reached.");
  try {
    const response=await fetch(url,{method:"POST",headers:{"content-type":"application/json"},body,redirect:"follow",cache:"no-store",signal:AbortSignal.timeout(25_000)});
    if(!response.ok)throw Error();
    // Apps Script content-service redirects the response to a one-time googleusercontent URL.
    if(response.url && !["script.google.com","script.googleusercontent.com"].includes(new URL(response.url).hostname))throw Error();
    const v=await response.json();
    if(!v||typeof v!=="object")throw Error();
    return v;
  }catch {throw Error("Shared sheet storage unavailable.");}
};
function requireSnapshot(value: Record<string, unknown>, write: boolean): Snapshot {
  if(value.ok!==true||!Number.isSafeInteger(value.revision)||(Number(value.revision)<0)||!value.tables||typeof value.tables!=="object")throw Error("Shared sheet read failed.");
  const tables=value.tables as Tables;
  if(Object.keys(tables).sort().join("|")!==[...SHEET_TABLES].sort().join("|")||SHEET_TABLES.some(n=>!Array.isArray(tables[n])||tables[n].length>5000))throw Error("Shared sheet data invalid.");
  if(write&&(typeof value.token!=="string"||!/^[a-f0-9-]{36}$/.test(value.token)))throw Error("Shared sheet lock failed.");
  return {tables,revision:Number(value.revision),token:write?value.token as string:undefined};
}
async function hydrate(snapshot: Snapshot) {
  const client=new PGlite("memory://");
  try {
    await client.waitReady;
    for(const sql of BOOTSTRAP_SQL_STATEMENTS)await client.exec(sql);
    for(const table of SHEET_TABLES)if(snapshot.tables[table].length) {
      // Identifiers are a fixed allowlist. All stored values travel as bound JSON parameters.
      await client.query(`insert into "${table}" select * from json_populate_recordset(null::"${table}", $1::json)`,[JSON.stringify(snapshot.tables[table])]);
    }
    await client.exec("select setval(pg_get_serial_sequence('events','id'), greatest(1, coalesce((select max(id) from events),1)), exists(select 1 from events))");
    return client;
  }catch {await client.close().catch(()=>{});throw Error("Shared sheet snapshot could not be loaded.");}
}
async function snapshotRows(client: PGlite): Promise<Tables> {
  const rows=await Promise.all(SHEET_TABLES.map(async table=>{
    const result=await client.query<{row:Record<string,unknown>}>(`select row_to_json(t) as row from "${table}" t`);
    return [table,result.rows.map(r=>r.row)] as const;
  }));
  return Object.fromEntries(rows) as Tables;
}
// Only known, non-data-bearing webhook categories may appear in logs.
function safeCommitCode(value:unknown) {
  const code=typeof value==="string"?value:"";
  return /^(?:busy|conflict|unauthorized|replay|invalid|invalid_snapshot|snapshot_limit|corrupt|storage_error|transport_unavailable|(?:read|write_props|write_batch)_(?:permission|quota|invalid|not_found|transient|failed))$/.test(code)?code:"unknown";
}
async function commit(ctx: Ctx, call: Transport) {
  if(!ctx.write||!ctx.snapshot.token)throw Error("Shared sheet write outside lease.");
  const tables=await snapshotRows(ctx.client), commitId=randomUUID();
  const data={action:"commit",token:ctx.snapshot.token,revision:ctx.snapshot.revision,commitId,tables};
  // Only an unknown transport outcome or a known transient remote response can
  // be retried. Reuse the commit ID and sign each attempt with a fresh nonce.
  // A different owner/expired revision is never retried as a new mutation.
  let result: Record<string,unknown> = {};
  const retryable = new Set(["busy","read_quota","read_transient","write_props_quota","write_props_transient","write_batch_quota","write_batch_transient"]);
  for (let attempt=0;attempt<3;attempt++) {
    try { result=await call(data); }
    catch { result={code:"transport_unavailable"}; }
    if(result.ok===true)break;
    if(attempt===2 || !(result.code==="transport_unavailable"||retryable.has(String(result.code))))break;
    await new Promise(r=>setTimeout(r,400*(attempt+1)));
  }
  const code = safeCommitCode(result.code);
  if(result.ok!==true||result.revision!==ctx.snapshot.revision+1)
    throw Error("Shared sheet write conflict or unavailable ("+(result.ok===true?"bad_revision":code)+").");
  ctx.snapshot={...ctx.snapshot,tables,revision:Number(result.revision)};
}
type ScopeOptions={write:boolean; transport?:Transport; shouldCommit?:(value:unknown)=>boolean};
const transportCtx=new AsyncLocalStorage<Transport>();
// Each request has its own relational query engine. Only the private Sheet is durable.
export async function withSheetScope<T>(options: ScopeOptions, work:()=>Promise<T>):Promise<T> {
  if(!sheetsEnabled()&&!options.transport)return work();
  if(requests.getStore())return work();
  const call=options.transport??transport;
  let response:Record<string,unknown>={};
  // Read-only founder views never lock out signups; writes acquire a fenced remote lease.
  const retries=options.write?3:1;
  for(let i=0;i<retries;i++) {
    response=await call({action:options.write?"acquire":"read"});
    if(response.code!=="busy")break;
    if(i+1<retries)await new Promise(r=>setTimeout(r,400*(i+1)));
  }
  const snapshot=requireSnapshot(response,options.write);
  let client:PGlite|undefined;
  try {
    client=await hydrate(snapshot);
    const ctx={client,db:drizzle(client,{schema}),snapshot,write:options.write};
    return await transportCtx.run(call,()=>requests.run(ctx,async()=>{
      const value=await work();
      if(options.write&&(options.shouldCommit?.(value)??true))await commit(ctx,call);
      return value;
    }));
  } finally {
    if(client)await client.close().catch(()=>{});
    if(snapshot.token)await call({action:"release",token:snapshot.token}).catch(()=>{});
  }
}
export async function withSheetRoute<T extends Response>(write:boolean, work:()=>Promise<T>):Promise<T|Response>{
  try{return await withSheetScope({write,shouldCommit:v=>v instanceof Response&&v.status<400},work);}
  catch{return Response.json({error:"Shared demo storage temporarily unavailable. Please retry shortly."},{status:503,headers:{"Cache-Control":"no-store","Retry-After":"3"}});}
}
// Persist lead/approval/safety state BEFORE an allowlisted real email is attempted.
// A reservation blocks retries of the exact same email after an uncertain process failure.
export async function reserveSheetEmail(to:string,subject:string,text:string):Promise<boolean>{
  if(!sheetsEnabled())return true;
  const ctx=requests.getStore(),call=transportCtx.getStore();
  if(!ctx?.write||!call)throw Error("Email requires an active shared-write scope.");
  const key="mail_fence_"+createHash("sha256").update(JSON.stringify([to.toLowerCase(),subject,text])).digest("hex");
  const [existing]=await ctx.db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key,key));
  if(existing)return false;
  await ctx.db.insert(schema.systemConfig).values({key,valueJson:{reserved:true}});
  await commit(ctx,call);
  return true;
}

/** Owner MailApp only: the already committed email fence and live lease are verified by GAS. Never retry this action. */
export async function sendSheetOwnerDemoEmail(input:{to:string;subject:string;text:string;activationId?:string}):Promise<boolean>{
  if(!sheetsEnabled())return false;
  const ctx=requests.getStore(),call=transportCtx.getStore();
  if(!ctx?.write||!ctx.snapshot.token||!call)throw Error("Owner mail requires a shared write lease.");
  const attemptId=createHash("sha256").update(JSON.stringify([input.to.toLowerCase(),input.subject,input.text])).digest("hex");
  const key="mail_fence_"+attemptId;
  if(!ctx.snapshot.tables.system_config.some(row=>row.key===key))throw Error("Owner mail requires durable reservation.");
  if(input.activationId){
    const token=/https:\/\/soo-rich\.vercel\.app\/result\/([A-Za-z0-9_-]{16,80})/.exec(input.text)?.[1];
    const lead=ctx.snapshot.tables.leads.find(r=>r.public_token===token&&r.email===input.to);
    const recipientHash=createHash("sha256").update(input.to).digest("hex");
    const grant=lead&&ctx.snapshot.tables.system_config.find(r=>r.key==="mail_demo_grant_"+lead.id)?.value_json as Record<string,unknown>|undefined;
    if(!grant||grant.activation_id!==input.activationId||grant.recipient_hash!==recipientHash)throw Error("Private demo grant missing.");
  }

  const response=await call({action:"send_owner_demo_email",token:ctx.snapshot.token,revision:ctx.snapshot.revision,attemptId,to:input.to,subject:input.subject,text:input.text,activationId:input.activationId});
  return response.ok===true&&response.accepted===true;
}
