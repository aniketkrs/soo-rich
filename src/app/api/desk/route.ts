import { NextResponse } from "next/server";
import { withSheetRoute } from "@/db/sheets";
import { getDesk } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

/** Everything the founder screens show, in one read. The proxy keeps this path behind founder sign-in. */
export async function GET() {
  return withSheetRoute(false, async () => {
    try {
      return NextResponse.json(await getDesk(), { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      console.error("GET /api/desk error", err);
      return NextResponse.json({ error: "Failed to load the desk" }, { status: 500 });
    }
  }, { shared: true });
}
