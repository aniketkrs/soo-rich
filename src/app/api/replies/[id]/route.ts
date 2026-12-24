import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";

export const dynamic = "force-dynamic";

async function handlePATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { draftStatus?: "approved" | "closed"; draftReply?: string };
    const db = await ensureDbReady();
    const [rep] = await db.select().from(schema.replies).where(eq(schema.replies.id, id)).limit(1);
    if (!rep) return NextResponse.json({ error: "Reply not found" }, { status: 404 });

    await db
      .update(schema.replies)
      .set({
        draftStatus: body.draftStatus ?? "approved",
        draftReply: body.draftReply ?? rep.draftReply,
      })
      .where(eq(schema.replies.id, id));

    // Closing a complaint ticket unpauses marketing (unless user sent STOP/unsubscribed!)
    if (body.draftStatus === "closed") {
      const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, rep.leadId)).limit(1);
      const open=(await db.select().from(schema.replies).where(eq(schema.replies.leadId, rep.leadId))).some(r=>(r.isComplaint||r.isDeliveryDelay)&&r.draftStatus!=="closed");
      if (lead && !open && !lead.unsubscribedAt && ["launch_updates","founding_tester","archetype_nurture","city_waitlist"].includes(lead.route)) {
        await db
          .update(schema.leads)
          .set({ marketingPaused: false, pauseReason: null, needsHumanReview: false, resolvedAt: new Date() })
          .where(eq(schema.leads.id, lead.id));
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/replies/[id] error", err);
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }
}

export async function PATCH(...args: Parameters<typeof handlePATCH>) { return withSheetRoute(true, () => handlePATCH(...args)); }
