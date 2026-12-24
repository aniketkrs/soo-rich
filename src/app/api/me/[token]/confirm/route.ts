import { withSheetRoute } from "@/db/sheets";
import { ensureDbReady, schema } from "@/db";
import { eq } from "drizzle-orm";
import { confirmFollowUps, hasConfirmedFollowUps } from "@/lib/services/follow-ups";
export const dynamic = "force-dynamic";
export async function POST(request:Request, {params}:{params:Promise<{token:string}>}) {
  const {token}=await params;
  const body=await request.formData().catch(()=>null);
  if(body?.get("confirm")!=="yes")return Response.json({error:"Please explicitly confirm."},{status:400});
  return withSheetRoute(true,async()=>{
    const db=await ensureDbReady();
    const [lead]=await db.select().from(schema.leads).where(eq(schema.leads.publicToken,token)).limit(1);
    if(!lead || !lead.emailConsent || lead.marketingPaused || lead.deletedAt || lead.unsubscribedAt)return Response.json({error:"Confirmation unavailable."},{status:400});
    if(!lead.doubleOptInConfirmed || !(await hasConfirmedFollowUps(lead.id)))await confirmFollowUps(lead);
    return new Response(null,{status:303,headers:{Location:"/confirm/"+encodeURIComponent(token),"Cache-Control":"no-store"}});
  });
}
