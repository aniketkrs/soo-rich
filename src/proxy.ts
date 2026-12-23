import {NextResponse,type NextRequest} from "next/server";
import {isAllowedHost,isDeployed,isLocalHost,requestOrigin} from "@/lib/deploy";
import {FOUNDER_COOKIE,founderGate,isFounderRequest,isPublicPath} from "@/lib/founder-auth";

export async function proxy(request:NextRequest){
  const host=request.headers.get("host"),origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
  // Locally only the Mac's own address is trusted (guards against DNS rebinding). On a deployment, its own host.
  const trusted=isAllowedHost(host);
  // A browser may send no Origin (or "null") on a same-origin POST because the page sets Referrer-Policy: no-referrer.
  // Sec-Fetch-Site is set by the browser itself, so a same-origin request without Origin is still safe to accept.
  const ownOrigins=["https://"+host,...(isLocalHost(host)?["http://"+host]:[])];
  const sameOrigin=(origin!==null&&ownOrigins.includes(origin))||((origin===null||origin==="null")&&site==="same-origin");
  const write=request.method!=="GET"&&request.method!=="HEAD"&&request.method!=="OPTIONS";
  if(!trusted || site==="cross-site" || (write && !sameOrigin)){
    return new Response(isDeployed()?"This request was refused.":"Open Soo Rich directly on this Mac.",{status:403});
  }

  const path=request.nextUrl.pathname;
  const founder=await isFounderRequest(request.cookies.get(FOUNDER_COOKIE)?.value);
  if(!founder && !isPublicPath(path,request.method)){
    const closed=founderGate()==="closed";
    if(path.startsWith("/api/")){
      return Response.json({error:closed?"The founder area is closed until FOUNDER_PASSWORD is set.":"Founder sign-in needed."},{status:closed?503:401,headers:{"Cache-Control":"no-store"}});
    }
    const login=new URL("/founder-login",requestOrigin(request));
    if(!closed)login.searchParams.set("next",path+request.nextUrl.search);
    const res=NextResponse.redirect(login,303);
    res.headers.set("Cache-Control","no-store");
    return res;
  }

  // Tell route handlers who is asking. Any copy of this header sent by the browser is replaced here.
  const headers=new Headers(request.headers);
  headers.set("x-soo-founder",founder?"1":"0");
  const res=NextResponse.next({request:{headers}});
  res.headers.set("X-Frame-Options","SAMEORIGIN");
  res.headers.set("Referrer-Policy","no-referrer");
  // Founder screens and data are never stored by a shared cache.
  if(!isPublicPath(path,request.method)) res.headers.set("Cache-Control","private, no-store");
  if(isDeployed()) res.headers.set("Strict-Transport-Security","max-age=31536000");
  return res;
}
