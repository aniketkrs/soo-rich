import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { retryLeadAi } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handlePOST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const res = await retryLeadAi(id);
    return NextResponse.json(res);
  } catch (err) {
    console.error("retry-ai error", err);
    return NextResponse.json({ error: "Retry failed" }, { status: 500 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
