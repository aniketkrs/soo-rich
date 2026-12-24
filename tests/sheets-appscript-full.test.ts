import {expect,it,vi} from "vitest";
import {createHmac,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {createContext,runInContext} from "node:vm";
import {withSheetScope,signedEnvelope,reserveSheetEmail} from "@/db/sheets";
import {processLeadSubmission} from "@/lib/services/pipeline";
const code=readFileSync("scripts/sheets/Code.gs","utf8");
it("full app -> actual Apps Script source mock, full seeded data, signed commit",async()=>{
 const p=new Map<string,string>(),cache=new Map<string,string>(),tabs=new Map<number,{properties:any,rows:any[][]}>(),secret="b".repeat(64);
 let lastFailure="",bytes=0,counts:Record<string,number>={},maxCell=0,busyOnce=false,failBatch=false,unicodeVerified=false;
 const commitAttempts:Array<{id:string;nonce:string}>=[];
 p.set("SOO_SHEET_SECRET",secret);
 const mock:any={
  Sheets:{Spreadsheets:{
   create(){return{spreadsheetId:"synthetic"}},
   get(){return{sheets:[...tabs.values()].map(t=>({properties:t.properties}))}},
   Values:{batchGet(_:string,{ranges}:any){return{valueRanges:ranges.map((r:string)=>({values:structuredClone([...tabs.values()].find(t=>t.properties.title===r.split("!")[0])!.rows)}))}}},
   batchUpdate({requests}:any){if(failBatch)throw Error("403 permission denied, synthetic-private-row");for(const r of requests){if(r.addSheet){const properties=r.addSheet.properties;tabs.set(properties.sheetId,{properties,rows:[]});continue}
    const u=r.updateCells,idx=u.start??u.range,t=tabs.get(idx.sheetId)!;const start=idx.rowIndex??idx.startRowIndex;const arr=u.rows.map((row:any)=>row.values.map((cell:any)=>{
      const v=cell.userEnteredValue?.stringValue??cell.userEnteredValue?.numberValue??cell.userEnteredValue?.boolValue??null;
      if(typeof v==="string"){maxCell=Math.max(maxCell,v.length);if(v.length>50000)throw Error("cell limit")}
      if(typeof v==="number"&&!Number.isFinite(v))throw Error("invalid number");
      return v;
    }));
    if(u.range){if(arr.length>u.range.endRowIndex-start)throw Error("range exceeds rows"); if(arr.some((row:any[])=>row.length>u.range.endColumnIndex-u.range.startColumnIndex))throw Error("range exceeds cols");}
    if(arr.length>t.properties.gridProperties.rowCount)throw Error("grid rows");
    t.rows.splice(start,u.range?u.range.endRowIndex-start:arr.length,...arr);
   }}
  }},
  PropertiesService:{getScriptProperties:()=>({getProperty:(k:string)=>p.get(k),setProperty:(k:string,v:string)=>p.set(k,v),deleteProperty:(k:string)=>p.delete(k)})},
  CacheService:{getScriptCache:()=>({get:(k:string)=>cache.get(k),put:(k:string,v:string)=>cache.set(k,v)})},
  LockService:{getScriptLock:()=>({waitLock(){},tryLock(){if(busyOnce){busyOnce=false;return false;}return true},releaseLock(){}})},
  Utilities:{Charset:{UTF_8:"UTF_8"},getUuid:()=>randomUUID(),computeHmacSha256Signature:(body:string,key:string,charset:string)=>{expect(charset).toBe("UTF_8");if(body.includes("हिन्दी"))unicodeVerified=true;return [...createHmac("sha256",key).update(body,"utf8").digest()]}},
  ContentService:{MimeType:{JSON:"json"},createTextOutput:(s:string)=>({setMimeType:()=>JSON.parse(s)})},
  console:{error:(msg:string)=>{lastFailure=msg}},structuredClone, capture:(err:any)=>{lastFailure=String(err?.message||err)}
 };
 runInContext(code,createContext(mock));
 mock.createPrivateStore();
 const transport=async(data:Record<string,unknown>)=>{
  const signed=signedEnvelope(secret,data),body=JSON.stringify(signed);if(data.action==="commit"){commitAttempts.push({id:String(data.commitId),nonce:JSON.parse(signed.payload).nonce});if(commitAttempts.length===1)busyOnce=true;bytes=Buffer.byteLength(body);counts=Object.fromEntries(Object.entries(data.tables as Record<string,unknown[]>).map(([k,v])=>[k,v.length]));}
  const result=mock.doPost({postData:{contents:body}});
  if(result.ok!==true&&result.code!=="busy"&&result.code!=="write_batch_permission")console.error("Mock script error",result.code,lastFailure);
  return result;
 };
 vi.stubEnv("SOO_DATABASE_MODE","sheets");
 try{
 const key="synthetic-commit@example.org";
 await withSheetScope({write:true,transport},async()=>{
  await processLeadSubmission({name:"Synthetic QA",email:key,city:"Gurugram",pincode:"122001",bedtime:"23:00",emailConsent:true,whatsappOptIn:false,openAnswer:"Synthetic हिन्दी — checkout",quizAnswers:{last_hour:"racing_thoughts"},cloudConsent:[]},{origin:"https://soo-rich.example"});
  expect(await reserveSheetEmail(key,"subject","body")).toBe(true);
 });
 const read=await transport({action:"read"});
 console.log("Actual app synthetic write counts",counts,"maxCell",maxCell,"bytes",bytes,"rev",read.revision);
 expect(read.ok).toBe(true);expect(read.revision).toBe(2);expect(read.tables.leads.length).toBeGreaterThan(100);
 expect(unicodeVerified).toBe(true);
 expect(commitAttempts[0].id).toBe(commitAttempts[1].id);
 expect(commitAttempts[0].nonce).not.toBe(commitAttempts[1].nonce);
 // Actual Apps Script source catches provider errors, returns a bounded category,
 // and logs no provider exception message or row content.
 failBatch=true;
 const lease=await transport({action:"acquire"});
 const failure=await transport({action:"commit",token:lease.token,revision:lease.revision,commitId:randomUUID(),tables:lease.tables});
 expect(failure).toEqual({ok:false,code:"write_batch_permission"});
 expect(lastFailure).toBe("Soo Rich Sheet failure: write_batch_permission");
 expect(lastFailure).not.toContain("synthetic-private-row");
 expect((await transport({action:"read"})).revision).toBe(2);
 await transport({action:"release",token:lease.token});
 }finally{vi.unstubAllEnvs();}
},120000);
