import {build} from 'esbuild';
import {readFileSync as read,writeFileSync,readdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {resolve} from 'node:path';
const utf=p=>read(p,'utf8');
const packed=p=>gzipSync(read(p)).toString('base64');
const asset=p=>'data:'+(p.endsWith('.woff2')?'font/woff2':'image/svg+xml')+';base64,'+read('public/'+p).toString('base64');
const style=readdirSync('.next/static/css').filter(f=>f.endsWith('.css')).map(f=>utf('.next/static/css/'+f)).join('\n')
  .replace(/url\(["']?\/(fonts\/[^"')]+|sky\.svg)["']?\)/g,(_,file)=>'url('+asset(file)+')');
const art=Object.fromEntries(readdirSync('public').filter(f=>f.endsWith('.svg')&&f!=='sky.svg').map(f=>[f.slice(0,-4),asset(f)]));
const dbDir='node_modules/@electric-sql/pglite/dist/';
const pg=Object.fromEntries(['pglite.wasm','initdb.wasm','pglite.data'].map(n=>[n,packed(dbDir+n)]));
const routes=readdirSync('src/app/api',{recursive:true}).filter(f=>f.endsWith('route.ts')&&!f.startsWith('connections/'));
const docs=['write-up','demo-script'].map(f=>utf('docs/'+f+'.md'));
const product=await build({
  entryPoints:['offline/app.jsx'],bundle:true,format:'esm',platform:'browser',external:['node:module'],target:'es2022',minify:true,write:false,jsx:'automatic',
  alias:{'next/link':resolve('offline/nav.jsx'),'next/navigation':resolve('offline/nav.jsx'),'next/server':resolve('offline/nav.jsx')},
  define:{'process.env.NODE_ENV':'"production"','process.env.LOCAL_AI':'"off"','process.env.OLLAMA_EMBED_MODEL':'undefined','process.env.OLLAMA_MODEL':'undefined'},
  plugins:[{name:'single-file',setup(b){
    b.onResolve({filter:/^offline-routes$/},()=>({path:'routes',namespace:'offline'}));
    b.onLoad({filter:/.*/,namespace:'offline'},()=>({resolveDir:process.cwd(),contents:
      routes.map((r,i)=>'import * as mod'+i+' from "./src/app/api/'+r+'";').join('\n')+
      'export default ['+routes.map((r,i)=>'['+JSON.stringify('/api/'+r.replace('/route.ts',''))+',mod'+i+']').join(',')+']'}));
    b.onLoad({filter:/src\/db\/index.ts$/},a=>({loader:'ts',contents:utf(a.path)
      .replace(/import (fs|path) from .+;/g,'')
      .replace(/  const dataDir = [\s\S]*?  state.pglite = client;/,'  const client = new PGlite("memory://",globalThis.memoryOptions);\n  state.pglite = client;')}));
    b.onLoad({filter:/src\/db\/seed.ts$/},a=>({loader:'ts',contents:utf(a.path).split('if (require.main')[0]
      .replace('import "dotenv/config";','').replace('import crypto from "node:crypto";','')
      .replace(/const hash = crypto.+;/,'const hash = String(seedIdx);')
      .replace(/const publicToken = .+;/,'const publicToken = "seed-"+i;')}));
    b.onLoad({filter:/src\/lib\/services\/pipeline.ts$/},a=>({loader:'ts',contents:utf(a.path)
      .replace('import crypto from "node:crypto";','const randomId=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,"0")).join("");')
      .replace(/crypto\.randomBytes\((\d+)\)\.toString\("[^"]+"\)/g,'randomId($1)')}));
    b.onLoad({filter:/src\/lib\/ai\/cloud.ts$/},()=>({contents:`
      export const selection=()=>"ollama",chosen=()=>[],charge=()=>0,modelLabel=()=>"Offline rules",dailyCap=()=>2;
      export const usageDate=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
      export function cloudCall(){throw Error("Offline")}`}));
    b.onLoad({filter:/src\/lib\/utils.ts$/},a=>({loader:'ts',contents:utf(a.path).replace('"http://127.0.0.1:3417"','location.href.split("#")[0]+"#"')}));
    b.onLoad({filter:/src\/app\/docs\/page.tsx$/},a=>({loader:'tsx',contents:utf(a.path)
      .replace(/^import .* from "node:.+$/gm,'').replace(/const raw=await readFile.+;/,'const raw=globalThis.brief[Number(demo)];')}));
    b.onLoad({filter:/SleepCheckFlow.tsx$/},a=>({loader:'tsx',contents:utf(a.path)
      .replace('Local AI + rules','Offline rules')
      .replace('Save my result and prepare my welcome email here.', 'Save my result in this tab and preview my welcome email. Refreshing clears my data.')}));
    b.onLoad({filter:/ResultExperience.tsx$/},a=>({loader:'tsx',contents:'import {OfflineCards, MailView} from "../../offline/media.jsx";\n'+utf(a.path)
      .replace('window.location.assign("/?deleted=1")','location.hash="/?deleted=1"')
      .replace(/<img\s+src=\{\x60\/api\/card[\s\S]+?<button type="button" onClick=/,'<OfflineCards lead={lead} arch={arch}/><div className="flex gap-2"><button type="button" onClick=')
      .replace(/<iframe title="Local welcome email"[^>]+\/>/,'<MailView id={resultEmail.id}/>')
      .replace('href={"/api/inbox/"','href={"#/api/inbox/"')}));
    b.onLoad({filter:/src\/app\/connections\/page.tsx$/},a=>({loader:'tsx',contents:utf(a.path)
      .replace('<p className="max-w-2xl','<p className="text-[#F8D89B]">Offline preview · Sign-in and key entry are disabled. Use Start Soo Rich.command for model connections.</p><p className="max-w-2xl')
      .replaceAll('disabled={busy}', 'disabled={true}').replace(/(<fieldset className="grid[^"]+") disabled=\{true\}/,'$1 disabled={busy}')
      .replace('<input value={model}', '<input disabled value={model}')
      .replace('<input autoComplete="off"','<input disabled autoComplete="off"')
      .replaceAll('<button className="soft" onClick=', '<button className="soft" disabled onClick=')
      .replace('disabled={def.kind==="api"&&!view.entries[p].env&&!secret&&!ready}','disabled={true}')
      .replace('Test a connection, choose tasks and save. The app starts in local mode each session.', 'Preview only · This tab uses local rules.')}));
  }}]
});
const js=product.outputFiles[0].text;
if(/api\.openai\.com|generativelanguage\.googleapis|api\.anthropic\.com/.test(js))throw Error('Cloud transport should be absent');
const file='Soo Rich Offline.html';
writeFileSync(file,'<!doctype html><html lang="en" class="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'wasm-unsafe-eval\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; frame-src \'self\' data: blob:; connect-src \'none\'"><title>Soo Rich · Offline</title><style>'+style+'</style></head><body class="font-sans"><div id="app" style="min-height:100vh">Opening Soo Rich…</div><script>globalThis.art='+JSON.stringify(art)+';globalThis.files='+JSON.stringify(pg)+';globalThis.brief='+JSON.stringify(docs)+';window.addEventListener("error",e=>{if(!document.querySelector("main"))document.getElementById("app").textContent=e.message})</script><script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script></body></html>');
console.log('Built',file);
