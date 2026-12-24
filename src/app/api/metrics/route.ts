import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { getLiveMetrics } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handleGET() {
  try {
    const metrics = await getLiveMetrics();
    return NextResponse.json(metrics);
  } catch (err) {
    console.error("metrics error", err);
    return NextResponse.json({ error: "Failed to load metrics" }, { status: 500 });
  }
}

export async function GET(...args: Parameters<typeof handleGET>) { return withSheetRoute(false, () => handleGET(...args)); }
