// Install in a dedicated Apps Script project owned by the personal spreadsheet owner.
// Enable Advanced Google Sheets service v4 and set SOO_SHEET_ID, SOO_SHEET_SECRET in Script Properties.
const TABLES = ['leads','messages','replies','events','audit_logs','feedback_examples','prompt_versions','eval_cases','experiments','system_config','daily_ai_spend'];
const META = '_meta';
const MAX_ROWS = 5000;
function headers_(name) {
  return name === 'leads' ? ['id','name','email','created_at','intent_score','route','journey_stage','email_consent','double_opt_in_confirmed','payload_json'] : ['id','payload_json'];
}
function cfg_() {
  const p=PropertiesService.getScriptProperties();
  const id=p.getProperty('SOO_SHEET_ID'), secret=p.getProperty('SOO_SHEET_SECRET');
  if (!id || !/^[0-9a-f]{64}$/.test(secret || '')) throw Error('not_configured');
  return {p,id,secret};
}
function json_(data) { return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON); }
function hex_(bytes) { return bytes.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join(''); }
function same_(a,b) {
  if (typeof a!=='string'||typeof b!=='string'||a.length!==b.length) return false;
  let d=0; for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;
}
function props_(id) {
  const map={};
  Sheets.Spreadsheets.get(id,{fields:'sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))'}).sheets.forEach(s=>map[s.properties.title]=s.properties);
  return map;
}
function cell_(v) { if(v===null||v===undefined)return {};return {userEnteredValue:typeof v==='number'?{numberValue:v}:typeof v==='boolean'?{boolValue:v}:{stringValue:String(v)}}; }
function row_(values) { return {values:values.map(cell_)}; }
// Narrow drive.file OAuth scope can create an app-authorized new spreadsheet.
// Existing spreadsheet IDs must never be overwritten automatically.
function createPrivateStore() {
  const p=PropertiesService.getScriptProperties();
  if(p.getProperty('SOO_SHEET_ID'))throw Error('An existing store ID is set. Do not replace it automatically.');
  const created=Sheets.Spreadsheets.create({properties:{title:'Soo Rich - Private Demo Data (App)'}});
  if(!created.spreadsheetId)throw Error('Store creation did not return an ID.');
  p.setProperty('SOO_SHEET_ID',created.spreadsheetId);
  setupSheet();
}
function setupSheet() {
  const id=PropertiesService.getScriptProperties().getProperty('SOO_SHEET_ID');
  if(!id)throw Error('No store ID configured.');
  const lock=LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const map=props_(id), req=[];
    if (map[META]) throw Error('Already initialized; do not initialize an existing store twice.');
    for(const name of [META,...TABLES]) {
      if(map[name])throw Error('Expected fresh private spreadsheet, found app-owned tab.');
      const sheetId=1000+[META,...TABLES].indexOf(name);
      if(Object.values(map).some(x=>x.sheetId===sheetId))throw Error('Sheet id conflict; use a fresh sheet.');
      const header=name===META?['revision','commit_id']:headers_(name);
      req.push({addSheet:{properties:{sheetId,title:name,gridProperties:{rowCount:Math.max(1000,MAX_ROWS+1),columnCount:header.length,frozenRowCount:1}}}});
      const rows=[row_(header)];
      if(name===META)rows.push(row_([0,'initial']));
      req.push({updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows,fields:'userEnteredValue'}});
    }
    Sheets.Spreadsheets.batchUpdate({requests:req},id);
  } finally {lock.releaseLock();}
}
function load_(id) {
  const ranges=[META+'!A1:B2',...TABLES.map(n=>n+'!A1:'+ (n==='leads'?'J':'B')+(MAX_ROWS+1))];
  const result=Sheets.Spreadsheets.Values.batchGet(id,{ranges,valueRenderOption:'UNFORMATTED_VALUE'}).valueRanges;
  const meta=result[0].values || [];
  if(meta[0]?.join('|')!=='revision|commit_id'||!Number.isSafeInteger(meta[1]?.[0]))throw Error('corrupt');
  const tables={};
  TABLES.forEach((n,i)=>{
    const cells=result[i+1].values||[], h=headers_(n);
    if(cells[0]?.join('|')!==h.join('|'))throw Error('corrupt');
    tables[n]=cells.slice(1).map(r=>{const payload=r[h.length-1];if(typeof payload!=='string')throw Error('corrupt');return JSON.parse(payload);});
  });
  return {revision:meta[1][0],commitId:meta[1][1],tables};
}
// Classify provider exceptions without exposing their message, sheet ID, cell
// values, JSON payload, credentials or other request data in a response/log.
function apiFailure_(phase,e) {
  const m=String(e&&e.message||e||'').toLowerCase();
  const kind=/permission|forbidden|unauthori|insufficient|\b403\b/.test(m)?'permission'
    :/quota|rate.?limit|resource.?exhausted|\b429\b/.test(m)?'quota'
    :/invalid|bad request|out of bounds|unknown field|\b400\b/.test(m)?'invalid'
    :/not found|\b404\b/.test(m)?'not_found'
    :/timeout|deadline|temporar|backend|internal error|\b50[0234]\b/.test(m)?'transient':'failed';
  return phase+'_'+kind;
}
function safeFailure_(phase,e) {
  const m=String(e&&e.message||'');
  if(/^(?:invalid_snapshot|snapshot_limit|corrupt|(?:read|write_props|write_batch)_(?:permission|quota|invalid|not_found|transient|failed))$/.test(m)) return m;
  return phase==='read'?apiFailure_('read',e):'storage_error';
}
function write_(id,current,tables,commitId) {
  if(!tables||Object.keys(tables).sort().join('|')!==TABLES.slice().sort().join('|'))throw Error('invalid_snapshot');
  let map;
  try {map=props_(id);}catch(e){throw Error(apiFailure_('write_props',e));}
  const req=[];
  TABLES.forEach(n=>{
    const h=headers_(n), rows=tables[n];
    if(!Array.isArray(rows)|| rows.length>MAX_ROWS)throw Error('snapshot_limit');
    const ids=new Set();
    const next=[row_(h),...rows.map(r=>{
      if(!r||typeof r!=='object'||Array.isArray(r))throw Error('invalid_snapshot');
      const id=r.id??r.key??r.day_key;
      if(!['string','number'].includes(typeof id)||ids.has(String(id)))throw Error('invalid_snapshot');ids.add(String(id));
      const payload=JSON.stringify(r);if(payload.length>45000)throw Error('snapshot_limit');
      return row_(n==='leads'?[id,r.name,r.email,r.created_at,r.intent_score,r.route,r.journey_stage,r.email_consent,r.double_opt_in_confirmed,payload]:[id,payload]);
    })];
    const oldRows=current.tables[n].length+1;
    req.push({updateCells:{range:{sheetId:map[n].sheetId,startRowIndex:0,endRowIndex:Math.max(oldRows,next.length),startColumnIndex:0,endColumnIndex:h.length},rows:next,fields:'userEnteredValue'}});
  });
  req.push({updateCells:{start:{sheetId:map[META].sheetId,rowIndex:1,columnIndex:0},rows:[row_([current.revision+1,commitId])],fields:'userEnteredValue'}});
  // A single atomic API call writes all tables and revision; also clears removed rows.
  try {Sheets.Spreadsheets.batchUpdate({requests:req},id);}
  catch(e){throw Error(apiFailure_('write_batch',e));}
}
// Optional Script Property override. Anything unset, malformed or above the ceiling keeps the default.
function limit_(p,name,fallback,max) {
  const value=(p.getProperty(name)||'').trim();
  return /^[1-9]\d{0,2}$/.test(value)&&Number(value)<=max?Number(value):fallback;
}
// Explicit, private, bounded transactional demo sender. This is an explicit provider, not a
// fallback or automatic resend. It never reads Gmail and has no CC/BCC support.
// The caller must hold the live Sheet write lease and have committed the fence
// for the exact payload before MailApp can be invoked.
function sendOwnerDemoEmail_(config,request,lease,live) {
  const {p,id}=config;
  if(!live||!same_(lease.token,request.token))return {ok:false,code:'conflict'};
  const owner=(p.getProperty('SOO_MAILAPP_OWNER_EMAIL')||'').trim().toLowerCase();
  const to=typeof request.to==='string'?request.to.trim().toLowerCase():'';
  const activation=(p.getProperty('SOO_MAILAPP_ACTIVATION_ID')||'').trim();
  // Single recipient only: reject commas, spaces, newline/header injection
  // and group/list syntax rather than handing it to MailApp.
  const validEmail=v=>typeof v==='string'&&v.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_{}|~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(v);
  if(!validEmail(owner)||!validEmail(to))return {ok:false,code:'mail_invalid'};
  if(activation&&!/^[A-Za-z0-9_-]{16,64}$/.test(activation))
    return {ok:false,code:'mail_activation_required'};
  const subject=request.subject,text=request.text,attemptId=request.attemptId;
  if(typeof subject!=='string'||subject.length<1||subject.length>180||/[\r\n]/.test(subject)||
     typeof text!=='string'||text.length<1||text.length>12000||!(/^[0-9a-f]{64}$/.test(attemptId||'')))
    return {ok:false,code:'mail_invalid'};
  const isRetry=/^Owner demo retry: Your Soo Rich archetype: .{1,100}$/.test(subject);
  const isResult=/^Your Soo Rich archetype: .{1,100}$/.test(subject)||
    ['Your city waitlist','Your sleep check','Thinking of you — support is here','A quick note before anything else'].includes(subject);
  const isNugget=/^Your evening nugget [123]$/.test(subject);
  const isFollowUp=['A small evening ritual for tonight','One quiet moment tonight',
    'Which little ritual stayed with you?'].includes(subject);
  if(!isResult&&!isRetry&&!isNugget&&!isFollowUp)return {ok:false,code:'mail_invalid'};
  // A demo recipient may receive only their own standard scorecard once per
  // activation, then up to three fixed follow-ups after confirming email
  // updates. Never retries, care/marketing drafts, or owner nuggets.
  const ordinaryResult=/^Your Soo Rich archetype: .{1,100}$/.test(subject)||
    ['Your city waitlist','Your sleep check'].includes(subject);
  if(to!==owner&&(!(ordinaryResult||isFollowUp)||!activation))return {ok:false,code:'mail_owner_only'};
  const needsGrant=activation&&(ordinaryResult||(isFollowUp&&to!==owner));
  if(needsGrant&&!same_(activation,request.activationId))
    return {ok:false,code:'mail_activation_required'};
  const digest=hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify([to,subject,text]),Utilities.Charset.UTF_8));
  if(!same_(digest,attemptId))return {ok:false,code:'mail_invalid'};
  const links=text.match(/https?:\/\/[^\s<>'"]+/g)||[];
  const linkMatches=links.map(link=>/^https:\/\/soo-rich\.vercel\.app\/(result|confirm|unsubscribe)\/([A-Za-z0-9_-]{16,80})$/.exec(link));
  if(!linkMatches.length||linkMatches.some(m=>!m)||!linkMatches.some(m=>m[1]==='result')||
     !linkMatches.some(m=>m[1]==='unsubscribe'))return {ok:false,code:'mail_invalid'};
  const token=linkMatches[0][2];
  if(linkMatches.some(m=>m[2]!==token))return {ok:false,code:'mail_invalid'};
  const snap=load_(id);
  if(request.revision!==snap.revision)return {ok:false,code:'conflict'};
  const lead=snap.tables.leads.find(r=>r.public_token===token&&String(r.email||'').toLowerCase()===to);
  if(!lead||lead.is_seed||lead.is_spam||lead.deleted_at||lead.unsubscribed_at||!lead.email_consent||
    ['blocked_abuse','blocked_spam'].includes(lead.route))return {ok:false,code:'mail_owner_only'};
  if((isNugget||isFollowUp)&&(!lead.double_opt_in_confirmed||lead.marketing_paused))return {ok:false,code:'mail_not_eligible'};
  if(isRetry&&!snap.tables.messages.some(m=>m.lead_id===lead.id&&m.kind==='result_email'&&
    ['preview_only','failed'].includes(m.delivery_status)&&!m.provider_message_id))return {ok:false,code:'mail_not_eligible'};
  const fence=snap.tables.system_config.find(r=>r.key==='mail_fence_'+attemptId&&r.value_json&&r.value_json.reserved===true);
  if(!fence)return {ok:false,code:'mail_fence_missing'};
  const attemptKey='mail_attempt_'+attemptId;
  if(p.getProperty(attemptKey))return {ok:false,code:'mail_already_reserved'};
  // Each result or follow-up needs a durable grant, written by the app only
  // after its invite or daily-limit gate and consent. No open relay.
  let recipientKey='',activationCountKey='',activationCount=0,followUpKey='',followUpCount=0;
  if(needsGrant){
    const recipientHash=hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,to,Utilities.Charset.UTF_8));
    const activationHash=hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,activation,Utilities.Charset.UTF_8));
    const grant=snap.tables.system_config.find(r=>r.key==='mail_demo_grant_'+lead.id&&r.value_json&&
      r.value_json.activation_id===activation&&same_(r.value_json.recipient_hash,recipientHash));
    if(!grant)return {ok:false,code:'mail_private_demo_required'};
    if(isFollowUp){
      followUpKey='mail_followups_'+activationHash+'_'+recipientHash;
      followUpCount=Number(p.getProperty(followUpKey)||'0');
      if(!Number.isSafeInteger(followUpCount)||followUpCount<0||followUpCount>=3)
        return {ok:false,code:'mail_followup_quota'};
    }else{
      recipientKey='mail_recipient_'+activationHash+'_'+recipientHash;
      activationCountKey='mail_activation_count_'+activationHash;
      if(p.getProperty(recipientKey))return {ok:false,code:'mail_recipient_already_reserved'};
      activationCount=Number(p.getProperty(activationCountKey)||'0');
      if(!Number.isSafeInteger(activationCount)||activationCount<0||
         activationCount>=limit_(p,'SOO_MAILAPP_RECIPIENT_LIMIT',10,50))
        return {ok:false,code:'mail_activation_quota'};
    }
  }
  // Conservative additional per-day cap, including owner retry/nuggets.
  const day=Utilities.formatDate(new Date(),'Asia/Kolkata','yyyyMMdd'),dayKey='mail_day_'+day;
  const count=Number(p.getProperty(dayKey)||'0');
  if(!Number.isSafeInteger(count)||count<0||count>=limit_(p,'SOO_MAILAPP_DAILY_LIMIT',15,60))return {ok:false,code:'mail_quota'};
  try {if(MailApp.getRemainingDailyQuota()<1)return {ok:false,code:'mail_quota'};}
  catch(_){return {ok:false,code:'mail_provider_unavailable'};}
  // Store reservation BEFORE delivery, even if the call fails or the response
  // is lost. The marker consists solely of a digest and UTC timestamp.
  const props={};props[attemptKey]=String(Date.now());props[dayKey]=String(count+1);
  if(recipientKey){props[recipientKey]=String(Date.now());props[activationCountKey]=String(activationCount+1);}
  if(followUpKey)props[followUpKey]=String(followUpCount+1);
  p.setProperties(props,false);
  try {
    MailApp.sendEmail({to,subject,body:text,name:'Soo Rich (concept demo)'});
    return {ok:true,accepted:true};
  }catch(_){
    console.error('Soo Rich owner MailApp failure: mail_send_uncertain');
    return {ok:false,code:'mail_send_uncertain'};
  }
}
function doGet(){return json_({ok:false,code:'unauthorized'});}
function doPost(e){
  let config, request;
  try {
    config=cfg_();
    if(!e?.postData?.contents || e.postData.contents.length>3000000) return json_({ok:false,code:'invalid'});
    const envelope=JSON.parse(e.postData.contents);
    if(typeof envelope.payload!=='string'||typeof envelope.signature!=='string')return json_({ok:false,code:'unauthorized'});
    const expected=hex_(Utilities.computeHmacSha256Signature(envelope.payload,config.secret,Utilities.Charset.UTF_8));
    if(!same_(expected,envelope.signature))return json_({ok:false,code:'unauthorized'});
    request=JSON.parse(envelope.payload);
    if(!Number.isSafeInteger(request.at)||Math.abs(Date.now()-request.at)>60000||!/^[-a-f0-9]{36}$/.test(request.nonce||''))return json_({ok:false,code:'unauthorized'});
  }catch(_){return json_({ok:false,code:'unauthorized'});}
  const {p,id}=config, lock=LockService.getScriptLock();
  if(!lock.tryLock(5000))return json_({ok:false,code:'busy'});
  let phase='dispatch';
  try {
    const cache=CacheService.getScriptCache(),nonce='nonce:'+request.nonce;
    if(cache.get(nonce))return json_({ok:false,code:'replay'});
    cache.put(nonce,'1',120);
    const lease=JSON.parse(p.getProperty('lease')||'null');
    const live=lease&&lease.expires>Date.now();
    if(request.action==='read'){phase='read';return json_({ok:true,...load_(id)});}
    if(request.action==='acquire'){
      if(live)return json_({ok:false,code:'busy'});
      phase='read';const snap=load_(id), token=Utilities.getUuid();phase='dispatch';
      p.setProperty('lease',JSON.stringify({token,expires:Date.now()+180000}));
      return json_({ok:true,...snap,token});
    }
    if(request.action==='release'){
      if(lease&&same_(lease.token,request.token))p.deleteProperty('lease');
      return json_({ok:true});
    }
    if(request.action==='send_owner_demo_email'){phase='read';return json_(sendOwnerDemoEmail_(config,request,lease,live));}
    if(request.action==='commit'){
      phase='read';const snap=load_(id);phase='dispatch';
      if(snap.commitId===request.commitId)return json_({ok:true,revision:snap.revision});
      if(!live||!same_(lease.token,request.token)||request.revision!==snap.revision||!/^[-a-f0-9]{36}$/.test(request.commitId||''))return json_({ok:false,code:'conflict'});
      phase='write';write_(id,snap,request.tables,request.commitId);phase='dispatch';
      p.setProperty('lease',JSON.stringify({token:lease.token,expires:Date.now()+180000}));
      return json_({ok:true,revision:snap.revision+1});
    }
    return json_({ok:false,code:'invalid'});
  }catch(e){const code=safeFailure_(phase,e);console.error('Soo Rich Sheet failure: '+code);return json_({ok:false,code});}finally{lock.releaseLock();}
}
