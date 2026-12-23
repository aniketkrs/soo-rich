import { NextResponse } from "next/server";
import { getLeadFullByToken } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const data = await getLeadFullByToken(token);
    if (!data) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET by-token error", err);
    return NextResponse.json({ error: "Failed to load lead" }, { status: 500 });
  }
}
