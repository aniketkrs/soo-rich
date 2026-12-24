import { withSheetRoute } from "@/db/sheets";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { buildSooRichEmailHtml } from "@/lib/email/local";
import { getAppBaseUrl } from "@/lib/utils";

async function handleGET(req: Request, {params}: {params:Promise<{id:string}>}) {
  const db=await ensureDbReady();
  const [msg]=await db.select().from(schema.messages).where(eq(schema.messages.id,(await params).id));
  if(!msg || !["preview_only","sent"].includes(msg.deliveryStatus) || msg.approvalStatus==="pending_approval")return new Response(null,{status:404});
  const [lead]=await db.select().from(schema.leads).where(eq(schema.leads.id,msg.leadId));
  if(!lead || lead.deletedAt)return new Response(null,{status:404});
  const url=getAppBaseUrl(new URL(req.url).origin),token=lead.publicToken;
  const html=buildSooRichEmailHtml({
    subject:msg.subject||"Your evening note",body:msg.body,
    unsubscribeUrl:url+"/unsubscribe/"+token,journeyUrl:url+"/result/"+token,
    confirmUrl:msg.kind==="result_email" && lead.emailConsent && !lead.doubleOptInConfirmed && !lead.marketingPaused?url+"/confirm/"+token:undefined
  });
  return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'","Cache-Control":"private, no-store"}});
}

export async function GET(...args: Parameters<typeof handleGET>) { return withSheetRoute(false, () => handleGET(...args)); }
