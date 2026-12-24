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
