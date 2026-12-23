import {NextResponse,type NextRequest} from "next/server";
export function proxy(request:NextRequest){
  const host=request.headers.get("host"),origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
  const trusted=host==="127.0.0.1:3417"||host==="localhost:3417";
  // A browser may send no Origin (or "null") on a same-origin POST because the page sets Referrer-Policy: no-referrer.
  // Sec-Fetch-Site is set by the browser itself, so a same-origin request without Origin is still safe to accept.
  const sameOrigin=origin==="http://"+host||((origin===null||origin==="null")&&site==="same-origin");
  if(!trusted || site==="cross-site" || (request.method!=="GET" && request.method!=="HEAD" && !sameOrigin)){
    return new Response("Open Soo Rich directly on this Mac.",{status:403});
  }
  const res=NextResponse.next();
  res.headers.set("X-Frame-Options","SAMEORIGIN");
  res.headers.set("Referrer-Policy","no-referrer");
  return res;
}
