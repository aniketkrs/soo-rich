import {FOUNDER_COOKIE} from "@/lib/founder-auth";

import {requestOrigin} from "@/lib/deploy";

export const dynamic="force-dynamic";

export async function POST(req:Request){
  return new Response(null,{status:303,headers:{
    Location:new URL("/founder-login",requestOrigin(req)).toString(),
    "Set-Cookie":`${FOUNDER_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    "Cache-Control":"no-store"
  }});
}
