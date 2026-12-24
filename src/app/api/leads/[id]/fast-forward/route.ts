import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { fastForwardLead } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handlePOST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      stage: "launch_day" | "night_2" | "week_1" | "reorder";
      outOfStock?: boolean;
    };
    if (!["launch_day", "night_2", "week_1", "reorder"].includes(body.stage)) {
      return NextResponse.json({ error: "Invalid stage" }, { status: 400 });
    }
    const origin = new URL(request.url).origin;
    const res = await fastForwardLead({
      leadId: id,
      stage: body.stage,
      outOfStock: body.outOfStock,
      origin,
    });
    if (!res.ok) return NextResponse.json(res, { status: 400 });
    return NextResponse.json(res);
  } catch (err) {
    console.error("fast-forward error", err);
    return NextResponse.json({ error: "Fast-forward failed" }, { status: 500 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
