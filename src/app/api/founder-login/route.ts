import {FOUNDER_COOKIE,FOUNDER_SESSION_SECONDS,founderGate,makeSessionValue,passwordMatches,safeNext} from "@/lib/founder-auth";

import {requestOrigin} from "@/lib/deploy";

export const dynamic="force-dynamic";

// A few tries per address per 10 minutes, so the password can't be guessed quickly.
const runtime=globalThis as typeof globalThis & {sooLoginTries?:Map<string,{n:number;at:number}>};
const tries=runtime.sooLoginTries??=new Map();
const WINDOW=10*60*1000,MAX=8;

function back(req:Request,path:string,cookie?:string){
  const headers=new Headers({Location:new URL(path,requestOrigin(req)).toString(),"Cache-Control":"no-store"});
  if(cookie)headers.append("Set-Cookie",cookie);
  return new Response(null,{status:303,headers});
}

export async function POST(req:Request){
  const form=await req.formData().catch(()=>null);
  const typed=String(form?.get("password")??"").slice(0,200);
  const next=safeNext(String(form?.get("next")??""));
  const loginWith=(e:string)=>"/founder-login?e="+e+"&next="+encodeURIComponent(next);
  if(founderGate()!=="password")return back(req,founderGate()==="open"?next:loginWith("closed"));

  const ip=(req.headers.get("x-forwarded-for")||"").split(",")[0].trim()||"local";
  const now=Date.now(),t=tries.get(ip);
  if(t&&now-t.at<WINDOW&&t.n>=MAX)return back(req,loginWith("wait"));
  if(!await passwordMatches(typed)){
    tries.set(ip,t&&now-t.at<WINDOW?{n:t.n+1,at:t.at}:{n:1,at:now});
    await new Promise(r=>setTimeout(r,400));
    return back(req,loginWith("wrong"));
  }
  tries.delete(ip);
  const secure=new URL(req.url).protocol==="https:"||req.headers.get("x-forwarded-proto")==="https";
  const cookie=`${FOUNDER_COOKIE}=${await makeSessionValue()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${FOUNDER_SESSION_SECONDS}${secure?"; Secure":""}`;
  return back(req,next,cookie);
}
