import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { processLeadReply } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handlePOST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { text?: string; channel?: "whatsapp" | "email" };
    if (!body.text?.trim()) {
      return NextResponse.json({ error: "Reply text is required" }, { status: 400 });
    }
    const res = await processLeadReply({
      leadId: id,
      text: body.text.trim(),
      channel: body.channel ?? "whatsapp",
    });
    if (!res.ok) return NextResponse.json(res, { status: 404 });
    return NextResponse.json(res);
  } catch (err) {
    console.error("reply error", err);
    return NextResponse.json({ error: "Reply failed" }, { status: 500 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
