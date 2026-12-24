import { withSheetRoute } from "@/db/sheets";
import { getNuggetHours, setNuggetHours, validNuggetHours } from "@/lib/services/nugget-schedule";
export const dynamic = "force-dynamic";
export async function GET(request:Request) {
  if(request.headers.get("x-soo-founder")!=="1")return Response.json({error:"Founder sign-in needed."},{status:401});
  return withSheetRoute(false,async()=>Response.json({hours:await getNuggetHours(),mode:process.env.SOO_SCHEDULER_MODE==="owner_demo"?"owner demo":"off"}));
}
export async function POST(request:Request) {
  if(request.headers.get("x-soo-founder")!=="1")return Response.json({error:"Founder sign-in needed."},{status:401});
  const body=await request.json().catch(()=>null);
  if(!validNuggetHours(body?.hours))return Response.json({error:"Choose 1–3 increasing whole-hour delays between 1 and 24 hours."},{status:400});
  return withSheetRoute(true,async()=>{await setNuggetHours(body.hours);return Response.json({hours:body.hours});});
}
