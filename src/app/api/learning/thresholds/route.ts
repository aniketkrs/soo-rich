import { withSheetRoute } from "@/db/sheets";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { getSystemThresholds } from "@/lib/services/pipeline";

export const dynamic = "force-dynamic";

async function handlePOST(request: Request) {
  try {
    const body = (await request.json()) as { foundingMinScore?: number; nurtureMinScore?: number };
    const nextFounding = Math.max(45, Math.min(90, Math.round(Number(body.foundingMinScore ?? 70))));
    const nextNurture = Math.max(20, Math.min(nextFounding - 5, Math.round(Number(body.nurtureMinScore ?? 40))));

    const db = await ensureDbReady();
    const curr = await getSystemThresholds();
    const history = [
      { at: new Date().toISOString(), foundingMinScore: nextFounding, nurtureMinScore: nextNurture, by: "Kanav (accepted suggestion)" },
      ...curr.history,
    ].slice(0, 12);

    await db
      .insert(schema.systemConfig)
      .values({
        key: "thresholds",
        valueJson: {
          foundingMinScore: nextFounding,
          nurtureMinScore: nextNurture,
          confidenceMin: curr.confidenceMin,
          history,
        },
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.systemConfig.key,
        set: {
          valueJson: {
            foundingMinScore: nextFounding,
            nurtureMinScore: nextNurture,
            confidenceMin: curr.confidenceMin,
            history,
          },
          updatedAt: new Date(),
        },
      });

    await db.insert(schema.events).values({
      eventType: "threshold_accepted",
      actor: "human",
      summary: `Founder accepted new Founding invite cut-off: ${curr.foundingMinScore} → ${nextFounding}.`,
      detailJson: { prev: curr.foundingMinScore, next: nextFounding },
    });

    return NextResponse.json({
      ok: true,
      message: `Updated Founding cut-off from ${curr.foundingMinScore} to ${nextFounding} (human-approved).`,
    });
  } catch (err) {
    console.error("threshold update error", err);
    return NextResponse.json({ error: "Failed to update thresholds" }, { status: 500 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
