import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { processLeadReply } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

// A person's Night 2 check-in. The reply is tagged by the same pipeline the founder sees.
async function handlePOST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { text?: string };
  const text = (body.text ?? "").trim().slice(0, 2000);
  if (!text) return NextResponse.json({ error: "Please pick an answer or write a few words." }, { status: 400 });
  const db = await ensureDbReady();
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.publicToken, token)).limit(1);
  if (!lead || lead.deletedAt) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const res = await processLeadReply({ leadId: lead.id, text, channel: "email" });
  if (!res.ok) return NextResponse.json({ error: "Could not send your reply" }, { status: 400 });
  const [after] = await db.select().from(schema.leads).where(eq(schema.leads.id, lead.id)).limit(1);
  return NextResponse.json({
    ok: true,
    optedOut: !!after?.unsubscribedAt,
    paused: !!after?.marketingPaused && !after?.unsubscribedAt,
    care: after?.route === "distress_helpline",
  });
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
