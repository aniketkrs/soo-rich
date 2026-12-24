import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { ensureDbReady, schema } from "@/db";
import { getStockState } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handlePOST(request: Request) {
  try {
    const body = (await request.json()) as { productId: string; inStock: boolean };
    const db = await ensureDbReady();
    const curr = await getStockState();
    const next = { ...curr, [body.productId]: Boolean(body.inStock) };
    await db
      .insert(schema.systemConfig)
      .values({ key: "stock_state", valueJson: next, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: schema.systemConfig.key,
        set: { valueJson: next, updatedAt: new Date() },
      });
    return NextResponse.json({ ok: true, stockState: next });
  } catch (err) {
    console.error("stock config error", err);
    return NextResponse.json({ error: "Stock toggle failed" }, { status: 500 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
