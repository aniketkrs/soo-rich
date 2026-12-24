import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { deleteLeadDataDPDP } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handlePATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      becameBuyer?: boolean;
      needsHumanReview?: boolean;
      resolvedBy?: string;
      humanReviewNote?: string;
      route?: string;
      marketingPaused?: boolean;
      pauseJourney?: boolean;
    };
    const db = await ensureDbReady();
    const [existing] = await db
      .select()
      .from(schema.leads)
      .where(eq(schema.leads.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof body.becameBuyer === "boolean") {
      patch.becameBuyer = body.becameBuyer;
      patch.boughtAt = body.becameBuyer ? new Date() : null;
    }
    if (typeof body.needsHumanReview === "boolean") {
      patch.needsHumanReview = body.needsHumanReview;
      if (!body.needsHumanReview) {
        patch.resolvedAt = new Date();
        patch.resolvedBy = body.resolvedBy ?? "Kanav";
      }
    }
    if (typeof body.humanReviewNote === "string") patch.humanReviewNote = body.humanReviewNote;
    if (existing.route==="human_review" && !existing.unsubscribedAt && !existing.isSpam && !existing.pauseReason?.includes("escalated") && !existing.pauseReason?.includes("Negative") && body.route && ["launch_updates","archetype_nurture","founding_tester"].includes(body.route)) {
      patch.route=body.route; patch.marketingPaused=body.marketingPaused!==false;
    }

    // Founder pause: stops every next message. Resume never restarts someone who opted out or needs care.
    if (typeof body.pauseJourney === "boolean") {
      if (body.pauseJourney) { patch.marketingPaused = true; patch.pauseReason = "Paused by founder"; }
      else if (!existing.unsubscribedAt && existing.pauseReason === "Paused by founder") { patch.marketingPaused = false; patch.pauseReason = null; }
    }
    await db.update(schema.leads).set(patch).where(eq(schema.leads.id, id));

    await db.insert(schema.events).values({
      leadId: id,
      eventType: typeof body.becameBuyer === "boolean" ? "buyer_outcome_marked" : typeof body.pauseJourney === "boolean" ? (body.pauseJourney ? "journey_paused" : "journey_resumed") : "human_review_updated",
      actor: "human",
      summary:
        typeof body.becameBuyer === "boolean"
          ? `${existing.name} ${body.becameBuyer ? "marked as buyer (demo) — feeds Loop 2 thresholds!" : "unmarked as buyer."}`
          : typeof body.pauseJourney === "boolean"
            ? `Founder ${body.pauseJourney ? "paused" : "resumed"} ${existing.name}'s journey.`
            : `Human updated review for ${existing.name}${body.route ? ` → route: ${body.route}` : ""}.`,
      detailJson: body as Record<string, unknown>,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/leads/[id] error", err);
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }
}

async function handleDELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const res = await deleteLeadDataDPDP(id);
    if (!res.ok) return NextResponse.json(res, { status: 404 });
    return NextResponse.json(res);
  } catch (err) {
    console.error("DELETE /api/leads/[id] error", err);
    return NextResponse.json({ error: "Deletion failed" }, { status: 500 });
  }
}

export async function PATCH(...args: Parameters<typeof handlePATCH>) { return withSheetRoute(true, () => handlePATCH(...args)); }

export async function DELETE(...args: Parameters<typeof handleDELETE>) { return withSheetRoute(true, () => handleDELETE(...args)); }
