import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { buildWeeklyDigest } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handleGET() {
  try {
    const digest = await buildWeeklyDigest(false);
    return NextResponse.json(digest);
  } catch (err) {
    console.error("GET /api/digest error", err);
    return NextResponse.json({ error: "Failed to build digest" }, { status: 500 });
  }
}

async function handlePOST() {
  try {
    const digest = await buildWeeklyDigest(true);
    return NextResponse.json(digest);
  } catch (err) {
    console.error("POST /api/digest error", err);
    return NextResponse.json({ error: "Failed to regenerate digest" }, { status: 500 });
  }
}

export async function GET(...args: Parameters<typeof handleGET>) { return withSheetRoute(true, () => handleGET(...args)); }

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
