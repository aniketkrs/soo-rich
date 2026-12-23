import { NextResponse } from "next/server";
import { buildLearningPayload } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await buildLearningPayload();
    return NextResponse.json(payload);
  } catch (err) {
    console.error("GET /api/learning error", err);
    return NextResponse.json({ error: "Failed to load learning data" }, { status: 500 });
  }
}
