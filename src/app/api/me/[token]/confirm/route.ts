import { withSheetRoute } from "@/db/sheets";
import { ensureDbReady, schema } from "@/db";
import { eq } from "drizzle-orm";
import { getNuggetHours, hasExplicitNuggetConsent } from "@/lib/services/nugget-schedule";
export const dynamic = "force-dynamic";
export async function POST(request:Request, {params}:{params:Promise<{token:string}>}) {
  const {token}=await params;
  const body=await request.formData().catch(()=>null);
  if(body?.get("confirm")!=="yes")return Response.json({error:"Please explicitly confirm."},{status:400});
  return withSheetRoute(true,async()=>{
    const db=await ensureDbReady();
    const [lead]=await db.select().from(schema.leads).where(eq(schema.leads.publicToken,token)).limit(1);
    if(!lead || !lead.emailConsent || lead.marketingPaused || lead.deletedAt || lead.unsubscribedAt)return Response.json({error:"Confirmation unavailable."},{status:400});
    if(!lead.doubleOptInConfirmed || !(await hasExplicitNuggetConsent(lead.id))){
      const hours=await getNuggetHours();
      await db.update(schema.leads).set({doubleOptInConfirmed:true,updatedAt:new Date()}).where(eq(schema.leads.id,lead.id));
      await db.insert(schema.events).values({leadId:lead.id,eventType:"double_opt_in_confirmed",actor:"lead",summary:"Email updates confirmed explicitly.",detailJson:{nuggetHours:hours}});
    }
    return new Response(null,{status:303,headers:{Location:"/confirm/"+encodeURIComponent(token),"Cache-Control":"no-store"}});
  });
}
