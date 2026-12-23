import { NextResponse } from "next/server";
import { buildWeeklyDigest } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const digest = await buildWeeklyDigest(false);
    return NextResponse.json(digest);
  } catch (err) {
    console.error("GET /api/digest error", err);
    return NextResponse.json({ error: "Failed to build digest" }, { status: 500 });
  }
}

export async function POST() {
  try {
    const digest = await buildWeeklyDigest(true);
    return NextResponse.json(digest);
  } catch (err) {
    console.error("POST /api/digest error", err);
    return NextResponse.json({ error: "Failed to regenerate digest" }, { status: 500 });
  }
}
