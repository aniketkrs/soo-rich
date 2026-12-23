import { NextResponse } from "next/server";
import { getLiveMetrics } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const metrics = await getLiveMetrics();
    return NextResponse.json(metrics);
  } catch (err) {
    console.error("metrics error", err);
    return NextResponse.json({ error: "Failed to load metrics" }, { status: 500 });
  }
}
