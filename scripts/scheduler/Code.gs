// Separate standalone owner Apps Script, not the Sheet's data webhook project.
// Set Script Property SOO_SCHEDULER_SECRET to the same 32-byte random hex as Vercel.
// Install only after the owner explicitly enables the demo flag.
const SCHEDULER_URL = "https://soo-rich.vercel.app/api/internal/scheduler";
function runSooRichScheduler() {
  const secret=PropertiesService.getScriptProperties().getProperty("SOO_SCHEDULER_SECRET");
  if (!/^[a-f0-9]{64}$/.test(secret||"")) throw Error("Missing scheduler configuration");
  const timestamp=String(Date.now());
  const signature=Utilities.computeHmacSha256Signature("soo-rich-scheduler-v1:"+timestamp, secret)
    .map(b=>("0"+((b+256)%256).toString(16)).slice(-2)).join("");
  const res=UrlFetchApp.fetch(SCHEDULER_URL,{
    method:"post",headers:{"x-soo-scheduler-time":timestamp,"x-soo-scheduler-signature":signature},
    muteHttpExceptions:true,followRedirects:false
  });
  if(res.getResponseCode()!==200) throw Error("Scheduler not ready: HTTP "+res.getResponseCode());
  // The app only returns aggregate counters and done. Stop after this bounded demo.
  const result=JSON.parse(res.getContentText());
  if(result.done===true)uninstallSooRichScheduler();
  // Never log the secret, URL query, email address or response content.
}
function installSooRichScheduler() {
  const lock=LockService.getScriptLock();lock.waitLock(5000);
  try {
    if(!/^[a-f0-9]{64}$/.test(PropertiesService.getScriptProperties().getProperty("SOO_SCHEDULER_SECRET")||""))
      throw Error("Missing scheduler configuration");
    if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="runSooRichScheduler"))
      ScriptApp.newTrigger("runSooRichScheduler").timeBased().everyMinutes(5).create();
  }finally{lock.releaseLock();}
}
function uninstallSooRichScheduler() {
  for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="runSooRichScheduler")ScriptApp.deleteTrigger(t);
}
