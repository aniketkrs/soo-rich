import { withSheetRoute } from "@/db/sheets";
import {ensureDbReady,schema} from "@/db";
import {eq} from "drizzle-orm";
async function handlePOST(_:Request,{params}:{params:Promise<{id:string}>}) {
 const db=await ensureDbReady();
 const [m]=await db.select().from(schema.messages).where(eq(schema.messages.id,(await params).id));
 if(!m || m.deliveryStatus!=="preview_only")return new Response(null,{status:404});
 if(!m.openedAt){
 await db.update(schema.messages).set({openedAt:new Date()}).where(eq(schema.messages.id,m.id));
 await db.update(schema.leads).set({emailOpenedAt:new Date()}).where(eq(schema.leads.id,m.leadId));
 await db.insert(schema.events).values({leadId:m.leadId,eventType:"email_opened",actor:"lead",summary:"Opened the local email preview."});
 }
 return Response.json({ok:true});
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
