const vm=require('node:vm'),fs=require('fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const props=new Map(),cache=new Map(),tabs=new Map(),secret='b'.repeat(64),owner='owner@example.org',publicToken='abcdefghijklmnop';
props.set('SOO_SHEET_SECRET',secret);props.set('SOO_MAILAPP_OWNER_EMAIL',owner);
let calls=[],fail=false,logs=[];
const cellValue=c=>c.userEnteredValue?.stringValue??c.userEnteredValue?.numberValue??c.userEnteredValue?.boolValue??null;
const S={Spreadsheets:{
 create(){return{spreadsheetId:'synthetic'}},
 get(){return{sheets:[...tabs.values()].map(t=>({properties:t.properties}))}},
 Values:{batchGet(id,{ranges}){return{valueRanges:ranges.map(r=>({values:structuredClone([...tabs.values()].find(t=>t.properties.title===r.split('!')[0]).rows)}))}}},
 batchUpdate({requests}){for(const r of requests){if(r.addSheet){const properties=r.addSheet.properties;tabs.set(properties.sheetId,{properties,rows:[]})}else{const u=r.updateCells,i=u.start??u.range,t=tabs.get(i.sheetId),start=i.rowIndex??i.startRowIndex,a=u.rows.map(row=>row.values.map(cellValue));t.rows.splice(start,u.range?u.range.endRowIndex-start:a.length,...a)}}}
}};
const c={Sheets:S,PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),setProperties:o=>Object.entries(o).forEach(([k,v])=>props.set(k,v)),deleteProperty:k=>props.delete(k)})},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},LockService:{getScriptLock:()=>({waitLock(){},tryLock(){return true},releaseLock(){}})},Utilities:{Charset:{UTF_8:'UTF_8'},DigestAlgorithm:{SHA_256:'SHA_256'},getUuid:()=>crypto.randomUUID(),computeHmacSha256Signature:(p,k,charset)=>{assert.equal(charset,'UTF_8');return[...crypto.createHmac('sha256',k).update(p).digest()]},computeDigest:(algorithm,p,charset)=>{assert.equal(algorithm,'SHA_256');assert.equal(charset,'UTF_8');return[...crypto.createHash('sha256').update(p).digest()]},formatDate:()=> '20261224'},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},MailApp:{getRemainingDailyQuota:()=>100,sendEmail:p=>{calls.push(p);if(fail)throw Error('synthetic private provider error')}},console:{error:x=>logs.push(x)},structuredClone};
vm.createContext(c);vm.runInContext(fs.readFileSync('Code.gs','utf8'),c);c.createPrivateStore();
function call(data){const payload=JSON.stringify({...data,at:Date.now(),nonce:crypto.randomUUID()});return c.doPost({postData:{contents:JSON.stringify({payload,signature:crypto.createHmac('sha256',secret).update(payload).digest('hex')})}})}
const ac=call({action:'acquire'});assert.equal(ac.ok,true);const link='https://soo-rich.vercel.app/';const body='A synthetic हिन्दी note\nYour journey: '+link+'result/'+publicToken+'\nConfirm: '+link+'confirm/'+publicToken+'\nUnsubscribe: '+link+'unsubscribe/'+publicToken;
const digest=(to,subject,text)=>crypto.createHash('sha256').update(JSON.stringify([to,subject,text])).digest('hex');
const subjects=['Your Soo Rich archetype: The Night Owl','Owner demo retry: Your Soo Rich archetype: The Night Owl','Your evening nugget 1','Your evening nugget 2'];
ac.tables.leads=[{id:'lead1',public_token:publicToken,email:owner,email_consent:true,double_opt_in_confirmed:false,is_seed:false,is_spam:false,route:'archetype_nurture'}];
ac.tables.messages=[{id:'msg1',lead_id:'lead1',kind:'result_email',delivery_status:'preview_only',provider_message_id:null}];
ac.tables.system_config=subjects.map(subject=>({key:'mail_fence_'+digest(owner,subject,body),value_json:{reserved:true}}));
assert.equal(call({action:'commit',token:ac.token,revision:0,commitId:crypto.randomUUID(),tables:ac.tables}).revision,1);
const req=(subject,text=body,to=owner)=>({action:'send_owner_demo_email',token:ac.token,revision:1,to,subject,text,attemptId:digest(to,subject,text)});
assert.equal(c.doGet().code,'unauthorized');assert.equal(c.doPost({postData:{contents:'{}'}}).code,'unauthorized');
assert.equal(call(req(subjects[0],body,'attacker@example.org')).code,'mail_owner_only');
assert.equal(call({...req(subjects[0]),token:'not-your-token'}).code,'conflict');
assert.equal(call({...req(subjects[0]),revision:0}).code,'conflict');
assert.equal(call(req(subjects[0],body+'\nhttps://bad.example')).code,'mail_invalid');
assert.equal(call(req('arbitrary subject')).code,'mail_invalid');
assert.equal(call(req('Your Soo Rich archetype: no-fence')).code,'mail_fence_missing');
assert.equal(call(req(subjects[2])).code,'mail_not_eligible');
assert.equal(calls.length,0);
assert.deepEqual(call(req(subjects[0])),{ok:true,accepted:true});
assert.equal(calls.length,1);assert.equal(calls[0].to,owner);assert.equal(calls[0].name,'Soo Rich (concept demo)');assert.ok(!('cc' in calls[0])&&!('bcc' in calls[0]));
assert.equal(call(req(subjects[0])).code,'mail_already_reserved');assert.equal(calls.length,1);
assert.deepEqual(call(req(subjects[1])),{ok:true,accepted:true});assert.equal(calls.length,2);
assert.equal(call(req(subjects[1])).code,'mail_already_reserved');assert.equal(calls.length,2);
// Confirm the synthetic owner from the same lease, and simulate uncertain MailApp failure.
let snap=call({action:'read'});snap.tables.leads[0].double_opt_in_confirmed=true;
assert.equal(call({action:'commit',token:ac.token,revision:1,commitId:crypto.randomUUID(),tables:snap.tables}).revision,2);
fail=true;const n={...req(subjects[2]),revision:2};assert.equal(call(n).code,'mail_send_uncertain');assert.equal(calls.length,3);assert.equal(call(n).code,'mail_already_reserved');assert.equal(calls.length,3);
assert.deepEqual(logs,['Soo Rich owner MailApp failure: mail_send_uncertain']);
props.set('mail_day_20261224','15');const n2={...req(subjects[3]),revision:2};assert.equal(call(n2).code,'mail_quota');assert.equal(calls.length,3);
// A private dynamic recipient is enabled only after activation + a durable
 // grant from the app's private, consented signup gate.
 const activation='synthetic-demo-activation-1';
 props.set('SOO_MAILAPP_ACTIVATION_ID',activation);
 props.set('mail_day_20261224','3');fail=false;
 const ftoken='qrstuvwxyzabcdef',founder='founder@example.org';
 const fbody=body.replaceAll(publicToken,ftoken),fsubject='Your Soo Rich archetype: Founder';
 const secondSubject='Your sleep check',tToken='zyxwvutsrqponmlk',third='third@example.org',tBody=body.replaceAll(publicToken,tToken);
 const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
 let s2=call({action:'read'});
 s2.tables.leads.push({id:'lead2',public_token:ftoken,email:founder,email_consent:true,double_opt_in_confirmed:true,is_seed:false,is_spam:false,route:'archetype_nurture'});
 s2.tables.leads.push({id:'lead3',public_token:tToken,email:third,email_consent:true,is_seed:false,is_spam:false,route:'archetype_nurture'});
 for(const [a,b,c] of [[founder,fsubject,fbody],[founder,secondSubject,fbody],[third,fsubject,tBody]])
   s2.tables.system_config.push({key:'mail_fence_'+digest(a,b,c),value_json:{reserved:true}});
 assert.equal(call({action:'commit',token:ac.token,revision:2,commitId:crypto.randomUUID(),tables:s2.tables}).revision,3);
 const fr={...req(fsubject,fbody,founder),revision:3,activationId:activation};
 assert.equal(call({...fr,activationId:'fake'}).code,'mail_activation_required');
 assert.equal(call(fr).code,'mail_private_demo_required');
 assert.equal(call({...req(subjects[1],fbody,founder),revision:3}).code,'mail_owner_only');
 assert.equal(call({...req(subjects[2],fbody,founder),revision:3}).code,'mail_owner_only');
 assert.equal(call({...fr,text:body,attemptId:digest(founder,fsubject,body)}).code,'mail_owner_only');
 assert.equal(call({...fr,to:'founder@example.org,third@example.org'}).code,'mail_invalid');
 s2=call({action:'read'});
 s2.tables.system_config.push({key:'mail_demo_grant_lead2',value_json:{activation_id:activation,recipient_hash:hash(founder)}});
 s2.tables.system_config.push({key:'mail_demo_grant_lead3',value_json:{activation_id:activation,recipient_hash:hash(third)}});
 assert.equal(call({action:'commit',token:ac.token,revision:3,commitId:crypto.randomUUID(),tables:s2.tables}).revision,4);
 assert.deepEqual(call({...fr,revision:4}),{ok:true,accepted:true});assert.equal(calls.length,4);assert.equal(calls[3].to,founder);
 assert.equal(call({...fr,revision:4}).code,'mail_already_reserved');assert.equal(calls.length,4);
 const repeat={...req(secondSubject,fbody,founder),revision:4,activationId:activation};
 assert.equal(call(repeat).code,'mail_recipient_already_reserved');assert.equal(calls.length,4);
 // Fixed follow-ups reach a granted recipient only after they confirm, at most three times.
 const steps=['A small evening ritual for tonight','One quiet moment tonight','Which little ritual stayed with you?'];
 const reserve=(s,to,subject,text)=>s.tables.system_config.push({key:'mail_fence_'+digest(to,subject,text),value_json:{reserved:true}});
 let s3=call({action:'read'});
 for(const subject of steps){reserve(s3,founder,subject,fbody);reserve(s3,third,subject,tBody);}
 reserve(s3,founder,steps[0],fbody+'\nlater');
 assert.equal(call({action:'commit',token:ac.token,revision:4,commitId:crypto.randomUUID(),tables:s3.tables}).revision,5);
 const follow=(subject,text,to)=>({...req(subject,text,to),revision:5,activationId:activation});
 assert.equal(call(follow(steps[0],tBody,third)).code,'mail_not_eligible');
 assert.equal(call({...follow(steps[0],fbody,founder),activationId:undefined}).code,'mail_activation_required');
 for(const subject of steps)assert.deepEqual(call(follow(subject,fbody,founder)),{ok:true,accepted:true});
 assert.equal(call(follow(steps[0],fbody+'\nlater',founder)).code,'mail_followup_quota');
 assert.equal(calls.length,7);calls.length=4;
 props.set('mail_activation_count_'+hash(activation),'10');
 const tr={...req(fsubject,tBody,third),revision:5,activationId:activation};
 assert.equal(call(tr).code,'mail_activation_quota');assert.equal(calls.length,4);
 props.set('SOO_MAILAPP_RECIPIENT_LIMIT','999');assert.equal(call(tr).code,'mail_activation_quota');
 props.set('SOO_MAILAPP_RECIPIENT_LIMIT','20');assert.deepEqual(call(tr),{ok:true,accepted:true});
 assert.equal(call({action:'release',token:ac.token}).ok,true);
console.log('PASS signed owner-only provider: UTF-8 digest/fence/live revision, canonical links, no arbitrary recipient/subject, prior failed result retry only, private dynamic consent/grant/activation, one per recipient/cap10, persistent at-most-once marker, uncertain failure redaction and quota.');
