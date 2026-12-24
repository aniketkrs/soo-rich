import {NextResponse,type NextRequest} from "next/server";
import {adminHost,appBaseUrl,isAllowedHost,isDeployed,isLocalHost,requestOrigin,sideFor} from "@/lib/deploy";
import {FOUNDER_COOKIE,founderGate,isFounderRequest,isPublicPath} from "@/lib/founder-auth";

export async function proxy(request:NextRequest){
  const host=request.headers.get("host"),origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
  const path=request.nextUrl.pathname;
  const method=request.method.toUpperCase();
  // A clicked or redirected document link may legitimately be marked cross-site.
  // It must still traverse host splitting and the signed-cookie founder gate below.
  const documentNavigation=(method==="GET"||method==="HEAD")&&path!=="/api"&&!path.startsWith("/api/")
    &&request.headers.get("sec-fetch-mode")==="navigate"&&request.headers.get("sec-fetch-dest")==="document";
  // Locally only the Mac's own address is trusted (guards against DNS rebinding). On a deployment, its own host.
  const trusted=isAllowedHost(host);
  // Exact server-only time-trigger route; it independently verifies the HMAC.
  // No other route, browser write, founder cookie, or customer data is exposed.
  if(trusted && request.nextUrl.pathname==="/api/internal/scheduler" && request.method==="POST"
    && origin===null && site===null && process.env.SOO_SCHEDULER_MODE==="owner_demo"
    && /^\d{13}$/.test(request.headers.get("x-soo-scheduler-time")||"")
    && /^[a-f0-9]{64}$/.test(request.headers.get("x-soo-scheduler-signature")||"")){
    const headers=new Headers(request.headers);
    headers.delete("x-soo-founder");
    headers.delete("cookie");
    return NextResponse.next({request:{headers}});
  }
  // A browser may send no Origin (or "null") on a same-origin POST because the page sets Referrer-Policy: no-referrer.
  // Sec-Fetch-Site is set by the browser itself, so a same-origin request without Origin is still safe to accept.
  const ownOrigins=["https://"+host,...(isLocalHost(host)?["http://"+host]:[])];
  // On older browsers, trust an exact same-origin Referer only for the login form
  // when Origin and Fetch Metadata are both absent. Never accept an explicit foreign Origin.
  let legacyLoginOrigin=false;
  if(method==="POST"&&path==="/api/founder-login"&&origin===null&&site===null){
    try{
      const referrer=new URL(request.headers.get("referer")||"");
      legacyLoginOrigin=ownOrigins.includes(referrer.origin)&&referrer.pathname==="/founder-login";
    }catch{}
  }
  const sameOrigin=(origin!==null&&ownOrigins.includes(origin))||((origin===null||origin==="null")&&site==="same-origin")||legacyLoginOrigin;
  const write=request.method!=="GET"&&request.method!=="HEAD"&&request.method!=="OPTIONS";
  if(!trusted || (site==="cross-site"&&!documentNavigation) || (write && !sameOrigin)){
    return new Response(isDeployed()?"This request was refused.":"Open Soo Rich directly on this Mac.",{status:403});
  }

  // Two addresses on a deployment: the admin address serves the founder desk, every other address the user side.
  const side=sideFor(host);
  // A bookmarked user-host login should lead to the protected admin sign-in,
  // without exposing any founder route, cookie, or data on the public host.
  if(side==="user"&&path==="/founder-login"&&["GET","HEAD"].includes(request.method)){
    const res=NextResponse.redirect(new URL("/founder-login", "https://"+adminHost()),307);
    res.headers.set("Cache-Control","no-store");
    return res;
  }
  const founderOnly=!isPublicPath(path,request.method)||path==="/founder-login"||path.startsWith("/api/founder-log");
  if(side==="user"&&founderOnly){
    return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}});
  }
  if(side==="admin"){
    if(path==="/"){
      const res=NextResponse.redirect(new URL("/dashboard",requestOrigin(request)),307);
      res.headers.set("Cache-Control","no-store");
      return res;
    }
    // A person's own pages live on the user address, so their links keep working from either one.
    if(/^\/(result|confirm|unsubscribe)\//.test(path)){
      return NextResponse.redirect(new URL(path+request.nextUrl.search,appBaseUrl()),308);
    }
  }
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
  // Native form navigation under no-referrer can carry Origin: null. The
  // login document keeps its same-origin referrer, never sends it cross-origin.
  res.headers.set("Referrer-Policy",path==="/founder-login"?"same-origin":"no-referrer");
  // Founder screens and data are never stored by a shared cache.
  if(!isPublicPath(path,request.method)) res.headers.set("Cache-Control","private, no-store");
  if(isDeployed()) res.headers.set("Strict-Transport-Security","max-age=31536000");
  return res;
}
