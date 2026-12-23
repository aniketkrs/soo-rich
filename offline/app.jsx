import {createRoot} from 'react-dom/client';
import {AppShell} from '@/components/AppShell';
import {SleepCheckFlow} from '@/components/SleepCheckFlow';
import {ResultExperience} from '@/components/ResultExperience';
import {MailView} from './media.jsx';
import Dashboard from '@/app/dashboard/page';
import Review from '@/app/queue/page';
import Replies from '@/app/replies/page';
import Connections from '@/app/connections/page';
import Digest from '@/app/digest/page';
import Learning from '@/app/learning/page';
import Rules from '@/app/ai-vs-rules/page';
import Test from '@/app/playground/page';
import Docs from '@/app/docs/page';
import Confirm from '@/app/confirm/[token]/page';
import Unsubscribe from '@/app/unsubscribe/[token]/page';
import {providers,allJobs} from '@/lib/ai/providers';
import routes from 'offline-routes';
import {usePathname,useSearchParams} from './nav.jsx';

const pages={'/dashboard':Dashboard,'/queue':Review,'/replies':Replies,'/connections':Connections,'/digest':Digest,'/learning':Learning,'/ai-vs-rules':Rules,'/playground':Test};
const root=createRoot(document.getElementById('app'));
const settings={entries:Object.fromEntries(Object.entries(providers).map(([k,p])=>[k,{env:false,ready:k==='ollama',model:p.model}])),plan:allJobs('ollama'),used:0,limit:80,allowance:.02};
async function unpack(name){
 const bytes=Uint8Array.from(atob(globalThis.files[name]),c=>c.charCodeAt(0));
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Response(stream).arrayBuffer();
}
async function prepare(){
 const [pgliteWasmModule,initdbWasmModule,data]=await Promise.all([unpack('pglite.wasm').then(b=>WebAssembly.compile(b)),unpack('initdb.wasm').then(b=>WebAssembly.compile(b)),unpack('pglite.data')]);
 globalThis.memoryOptions={pgliteWasmModule,initdbWasmModule,fsBundle:new Blob([data])};
 delete globalThis.files;
 const stats=await dispatch('/api/metrics');
 if(!stats.ok)throw Error('Could not initialize the sample database.');
}
async function dispatch(path,init){
 const request=new Request('http://127.0.0.1:3417'+path,init),u=new URL(request.url);
 if(u.pathname==='/api/connections')return request.method==='GET'?Response.json(settings):new Response(null,{status:403});
 const parts=u.pathname.split('/');
 for(const [pattern,mod] of routes){
  const segments=pattern.split('/');
  if(segments.length!==parts.length||!mod[request.method])continue;
  const params={};
  if(!segments.every((s,i)=>s.startsWith('[')?!!(params[s.slice(1,-1)]=decodeURIComponent(parts[i])):s===parts[i]))continue;
  return mod[request.method](request,{params:Promise.resolve(params)});
 }
 return new Response(null,{status:404});
}
const ready=prepare();
function problem(err){
 const alert=document.createElement('p');alert.role='alert';alert.style.cssText='position:fixed;inset:auto 4% 14px;padding:14px;background:#32162e;color:white;z-index:100';
 alert.textContent='Offline session could not start. '+err.message;document.body.append(alert);
}
ready.catch(problem);
globalThis.fetch=async(path,init)=>{await ready;return dispatch(path,init)};
globalThis.EventSource=class {
 abort=new AbortController();
 constructor(path){this.read(path).catch(()=>{})}
 async read(path){
  const stream=await fetch(path,{signal:this.abort.signal});
  const reader=stream.body.getReader(),decoder=new TextDecoder();
  while(!this.abort.signal.aborted){
   const {done,value}=await reader.read();if(done)break;
   const line=decoder.decode(value);
   if(line.startsWith('data: '))this.onmessage?.({data:line.slice(6)});
  }
 }
 close(){this.abort.abort()}
};
async function render(){
 const url=location.hash,path=usePathname(),Page=pages[path];
 const token=path.split('/')[2];
 let node=<AppShell><SleepCheckFlow/></AppShell>;
 if(Page)node=<Page/>;
 if(path.startsWith('/result/'))node=<AppShell wide><ResultExperience token={token}/></AppShell>;
 if(path.startsWith('/api/inbox/'))node=<AppShell><button className="soft" onClick={()=>history.back()}>Back to journey</button><MailView id={path.split('/')[3]}/></AppShell>;
 if(path==='/docs')node=await Docs({searchParams:Object.fromEntries(useSearchParams())});
 if(['/confirm','/unsubscribe'].includes('/'+path.split('/')[1])){
   await ready;
   node=await (path.startsWith('/confirm/')?Confirm:Unsubscribe)({params:{token}});
 }
 if(location.hash!==url)return;
 root.render(<div key={url}>{node}<p style={{textAlign:'center',fontSize:13,padding:12,color:'#ddd6ef'}}>Offline session · Use fictional details. Refreshing clears this tab’s data. Live models require the Mac launcher.</p></div>);
 scrollTo(0,0);
}
addEventListener('hashchange',()=>render().catch(problem));
render().catch(problem);
