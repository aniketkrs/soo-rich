import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { buildMe } from "@/lib/services/me";
import { deleteLeadDataDPDP } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

// The user screen reads only this (see buildMe). No scores of intent, routes, flags, reasons or drafts leave here.
async function find(token: string) {
  const db = await ensureDbReady();
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.publicToken, token)).limit(1);
  return { db, lead: lead && !lead.deletedAt ? lead : null };
}

async function handleGET(_req: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { db, lead } = await find(token);
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await buildMe(db, lead));
}

async function handleDELETE(_req: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { lead } = await find(token);
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const res = await deleteLeadDataDPDP(lead.id);
  return NextResponse.json({ ok: res.ok });
}

export async function GET(...args: Parameters<typeof handleGET>) { return withSheetRoute(false, () => handleGET(...args)); }

export async function DELETE(...args: Parameters<typeof handleDELETE>) { return withSheetRoute(true, () => handleDELETE(...args)); }
