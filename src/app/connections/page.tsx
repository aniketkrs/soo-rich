"use client";
import {useEffect,useState} from "react";
import {FounderShell} from "@/components/FounderShell";
import {Button} from "@/components/ui/button";
import {allJobs,providers,providerIds,jobs,jobIds,type ConnectionView,type Provider} from "@/lib/ai/providers";
import {KeyRound,Monitor,UserRound,Check,ArrowDown,LockKeyhole} from "lucide-react";
import Link from "next/link";

export default function Connections(){
  const [view,set]=useState<ConnectionView|null>(null);
  const [p,pick]=useState<Provider>("codex");
  const [secret,setSecret]=useState("");
  const [model,setModel]=useState("");
  const [plan,assign]=useState(allJobs("ollama"));
  const [limit,cap]=useState(80);
  const [allowance,reserve]=useState(.02);
  const [busy,wait]=useState(false);
  const [ok,consent]=useState(false);
  const [notice,tell]=useState("");
  const def=providers[p];
  function reset(v:ConnectionView){
    set(v);assign(v.plan);cap(v.limit);reserve(v.allowance);
  }
  useEffect(()=>{fetch("/api/connections",{cache:"no-store"}).then(r=>r.json()).then(reset).catch(()=>tell("Could not load connections. Refresh to retry."))},[]);
  async function send(body:Record<string,unknown>,success:string){
    wait(true);tell(body.action==="login"?"Complete sign-in in the browser window opened by the CLI.":"Checking settings…");
    setSecret("");
    try{
      const r=await fetch("/api/connections",{method:"POST",headers:{"Content-Type":"application/json","X-Soo-Settings":"1"},body:JSON.stringify(body)});
      const v=await r.json();
      if(!r.ok){tell(v.error);return}
      if(body.action==="connect" || body.action==="login")set(v);
      else reset(v);
      tell(success);
      if(body.action==="disconnect"||body.action==="save")consent(false);
    }catch{tell("No response. Check the local server and try again.")}
    finally{wait(false)}
  }
  const ready=view?.entries[p].ready;
  const cloud=Object.values(plan).some(x=>x!=="ollama");
  return <FounderShell wide={false}>
    <div className="connections space-y-6">
      <div className="eyebrow"><LockKeyhole size={16}/> Connections · this Mac</div>
      <h1 className="font-serif text-5xl sm:text-6xl">Choose who reads each note.</h1>
      <p className="max-w-2xl text-[#CBC6DE]">Start locally or use an account you already have. Each model works from the same approvals, examples and buyer outcomes. Those records stay in one local database. This does not train a provider’s model.</p>
      <div className="rounded-2xl border border-[#E07A68]/60 bg-[#E07A68]/14 px-4 py-3 text-sm text-[#F2CFC8] leading-relaxed">
        <strong className="text-[#FFF6E7]">Fictional inputs &amp; permission warning:</strong> Never paste passwords, browser cookies or subscription tokens. External providers stay off until you tick the processing permission checkbox below, and each participant separately opts in on the sleep check form.
      </div>
      {view && <>
        <div className="flex items-center flex-wrap gap-3 text-sm">
          <b className="text-[#F8D89B]">Active now</b>
          {[...new Set(Object.values(view.plan))].map(q=><span key={q}>{providers[q].name}</span>)}
          <span className="text-[#CBC6DE]">{view.used}/{view.limit} cloud calls today</span>
          <button className="ml-auto underline underline-offset-4" disabled={busy} onClick={()=>send({action:"disconnect"},"All tasks are local. Keys entered here were cleared.")}>Return to local only</button>
        </div>
        <fieldset className="grid md:grid-cols-[.85fr_1.3fr] gap-4" disabled={busy}>
          <div className="space-y-2">
            {providerIds.map(q=>{
              const Icon=providers[q].kind==="account"?UserRound:q==="ollama"?Monitor:KeyRound;
              return <button key={q} type="button" aria-pressed={q===p} className="source" onClick={()=>{pick(q);setSecret("");setModel(view.entries[q].model);tell("")}}>
                <Icon size={19}/><div className="flex-1"><b>{providers[q].name}</b><small>{q==="ollama"?"On device":providers[q].kind==="account"?"Existing CLI sign-in":"Bring your own key"}</small></div>
                {view.entries[q].ready && <Check size={16} aria-label={q==="ollama"?"Default":"Verified"}/>}
              </button>
            })}
          </div>
          <div className="card-night rounded-3xl p-6 space-y-4">
            <h2 className="font-serif text-4xl">{def.name}</h2>
            <p>{def.note}</p>
            {def.kind==="api" && <label>API key
              <input autoComplete="off" spellCheck={false} type="password" value={secret} onChange={e=>setSecret(e.target.value)} placeholder={view.entries[p].env?"Server environment key available":ready?"Leave empty to reuse current key":"Paste key for this session"}/>
              <small>Keys entered here stay in server memory until you disconnect or restart. Never enter a password or a session cookie.</small>
            </label>}
            {def.kind==="account" && <>
              <button className="soft" onClick={()=>send({action:"login",provider:p},"Sign-in finished. Test the connection next.")}>Sign in with {def.name} ↗</button>
              <small>Already signed in? Go straight to the test. If the window doesn’t open, use <code>{p==="codex"?"codex login":"claude auth login"}</code> in Terminal. The CLI keeps its own login.</small>
            </>}
            {p!=="ollama" && <label>Model ID
              <input value={model} placeholder="Use account default" onChange={e=>setModel(e.target.value)} autoComplete="off"/>
            </label>}
            {p!=="ollama" && <button className="soft" disabled={def.kind==="api"&&!view.entries[p].env&&!secret&&!ready} onClick={()=>send({action:"connect",provider:p,key:secret||undefined,model,consent:true},"Test passed. Choose tasks below and save to activate.")}>Test & connect {def.name}</button>}
            {p!=="ollama" && <small>Testing sends one synthetic request. It can use paid quota. No lead data is included.</small>}
            {ready && <div className="flex gap-4 flex-wrap"><button className="soft" onClick={()=>{assign(allJobs(p));tell("All five tasks selected. Review and save below.")}}>Select for all tasks <ArrowDown size={14}/></button>
              {p!=="ollama" && <button className="underline" onClick={()=>send({action:"disconnect",provider:p},"Disconnected from this app. Your CLI login is unchanged.")}>Disconnect</button>}</div>}
          </div>
        </fieldset>
        <p role="status" aria-live="polite" className="text-[#F8D89B] sticky bottom-3 z-10 bg-[#14112e] rounded-xl px-4 py-3">{notice||"Test a connection, choose its tasks and save. The app starts in local mode each session."}</p>
        <fieldset disabled={busy} className="card-night rounded-3xl p-6 sm:p-8 space-y-5">
          <h2 className="font-serif text-4xl">One shared workflow</h2>
          <div className="grid sm:grid-cols-2 gap-5">{jobIds.map(job=><label key={job}>{jobs[job]}
            <select value={plan[job]} onChange={e=>assign({...plan,[job]:e.target.value as Provider})}>
              {providerIds.filter(q=>view.entries[q].ready).map(q=><option value={q} key={q}>{providers[q].name} · {view.entries[q].model||"account default"}</option>)}
            </select>
          </label>)}</div>
          <div className="grid sm:grid-cols-2 gap-5">
            <label>Cloud calls per day<input min={1} max={500} type="number" value={limit} onChange={e=>cap(Number(e.target.value))}/></label>
            <label>Budget per API request (USD)<input min=".001" max="10" step=".001" type="number" value={allowance} onChange={e=>reserve(Number(e.target.value))}/></label>
          </div>
          <small>Each API attempt reserves this amount against the daily estimate. Plan calls count toward the request limit. Set hard spending limits with your provider. A full prompt evaluation can use 60 calls plus retries.</small>
          {cloud && <label className="flex gap-3 items-start"><input type="checkbox" checked={ok} onChange={e=>consent(e.target.checked)}/>I allow selected providers to process opted-in notes and replies, approved wording, test inputs, aggregate metrics and simulated examples. Free text may contain private details. Signup consent is separate.</label>}
          <Button className="gold" disabled={busy||(cloud&&!ok)} onClick={()=>send({action:"save",plan,limit,allowance,consent:true},"Workflow saved for this server session.")}>Save workflow</Button>
          <Link href="/playground" className="ml-4 underline underline-offset-4">Try a sample</Link>
        </fieldset>
      </>}
    </div>
  </FounderShell>
}
