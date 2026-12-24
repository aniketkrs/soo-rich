import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { applyFounderMessageDecision } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handlePOST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      decision: "approved" | "edited_approved" | "rejected";
      editedBody?: string;
      reason?: string;
    };
    if (!["approved", "edited_approved", "rejected"].includes(body.decision)) {
      return NextResponse.json({ error: "Invalid decision" }, { status: 400 });
    }
    const res = await applyFounderMessageDecision({
      messageId: id,
      decision: body.decision,
      editedBody: body.editedBody,
      reason: body.reason,
      by: "Kanav",
    });
    if (!res.ok) return NextResponse.json(res, { status: 404 });
    return NextResponse.json(res);
  } catch (err) {
    console.error("decide message error", err);
    return NextResponse.json({ error: "Decision failed" }, { status: 500 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
