import {NextResponse,type NextRequest} from "next/server";
export function proxy(request:NextRequest){
  const host=request.headers.get("host"),origin=request.headers.get("origin");
  const trusted=host==="127.0.0.1:3417"||host==="localhost:3417";
  if(!trusted || request.headers.get("sec-fetch-site")==="cross-site" || (request.method!=="GET" && request.method!=="HEAD" && origin!=="http://"+host)){
    return new Response("Open Soo Rich directly on this Mac.",{status:403});
  }
  const res=NextResponse.next();
  res.headers.set("X-Frame-Options","SAMEORIGIN");
  res.headers.set("Referrer-Policy","no-referrer");
  return res;
}
