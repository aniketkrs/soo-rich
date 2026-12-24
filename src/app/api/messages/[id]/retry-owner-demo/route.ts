import { withSheetRoute } from "@/db/sheets";
import { retryOwnerResult } from "@/lib/services/owner-mail-retry";
export const dynamic="force-dynamic";
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  if(request.headers.get("x-soo-founder")!=="1")return Response.json({error:"Founder sign-in needed."},{status:401});
  const body=await request.json().catch(()=>null);
  if(body?.confirm!=="RETRY_OWNER_DEMO_EMAIL")return Response.json({error:"Explicit owner demo retry confirmation required."},{status:400});
  const {id}=await params;
  return withSheetRoute(true,async()=>{
    const result=await retryOwnerResult({messageId:id});
    return Response.json(result,{status:result.ok?200:409});
  });
}
