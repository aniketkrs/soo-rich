import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import {getSystemThresholds} from "@/lib/services/pipeline";
import { desc } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";

export const dynamic = "force-dynamic";

async function handleGET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tp = searchParams.get("touchpoint") ?? "all";
    const sentiment = searchParams.get("sentiment") ?? "all";

    await getSystemThresholds();
    const db = await ensureDbReady();
    const allReplies = await db.select().from(schema.replies).orderBy(desc(schema.replies.createdAt));
    const allLeads = await db.select({ id: schema.leads.id, name: schema.leads.name }).from(schema.leads);
    const nameById = new Map(allLeads.map((l) => [l.id, l.name]));

    let rows = allReplies;
    if (tp !== "all") rows = rows.filter((r) => r.touchpoint === tp);
    if (sentiment !== "all") rows = rows.filter((r) => r.sentiment === sentiment);

    return NextResponse.json({
      replies: rows.map((r) => ({
        ...r,
        leadName: nameById.get(r.leadId) ?? "Unknown",
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/replies error", err);
    return NextResponse.json({ error: "Failed to load replies" }, { status: 500 });
  }
}

export async function GET(...args: Parameters<typeof handleGET>) { return withSheetRoute(false, () => handleGET(...args)); }
