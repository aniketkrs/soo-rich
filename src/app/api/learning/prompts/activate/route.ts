import { withSheetRoute } from "@/db/sheets";
import {chosen,modelLabel} from "@/lib/ai/cloud";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";

export const dynamic = "force-dynamic";

async function handlePOST(request: Request) {
  try {
    const body = (await request.json()) as { promptId: string; rollback?: boolean };
    const db = await ensureDbReady();
    const [target] = await db
      .select()
      .from(schema.promptVersions)
      .where(eq(schema.promptVersions.id, body.promptId))
      .limit(1);
    if (!target) return NextResponse.json({ error: "Prompt not found" }, { status: 404 });

    const [active] = await db
      .select()
      .from(schema.promptVersions)
      .where(and(eq(schema.promptVersions.task, target.task), eq(schema.promptVersions.isActive, true)))
      .limit(1);

    const rollback=body.rollback && target.approvedBy && active && Number(target.version.split("-v")[1])<Number(active.version.split("-v")[1]);
    if(target.task!=="intent" || !active || target.isActive) return NextResponse.json({error:"Select an inactive intent version."},{status:400});
    if(!rollback){
      const config=await db.select().from(schema.systemConfig);
      const threshold=config.find(c=>c.key==="thresholds")?.valueJson.foundingMinScore??70;
      if(![active,target].every(v=>{const x=config.find(c=>c.key==="measured_"+v.id)?.valueJson;return x?.threshold===threshold && x?.model===(modelLabel("intent"))})) return NextResponse.json({error:"Run both prompts on the same model and threshold first. Simulated scores cannot promote a prompt."},{status:400});
      if((target.evalSafetyRecall??0)<(active.evalSafetyRecall??0))return NextResponse.json({error:"Safety recall fell."},{status:400});
    }
    if (!rollback && active && (target.evalAgreement ?? 0) <= (active.evalAgreement ?? 0)) {
      return NextResponse.json(
        {
          error: `Blocked by eval gate: ${target.version} (${target.evalAgreement ?? 0}%) does not beat active ${active.version} (${active.evalAgreement ?? 0}%).`,
        },
        { status: 400 }
      );
    }

    await db
      .update(schema.promptVersions)
      .set({ isActive: false })
      .where(eq(schema.promptVersions.task, target.task));

    await db
      .update(schema.promptVersions)
      .set({ isActive: true, approvedBy: "Local founder" })
      .where(eq(schema.promptVersions.id, target.id));

    await db.insert(schema.events).values({
      eventType: "prompt_activated",
      actor: "human",
      promptVersion: target.version,
      summary: `Founder switched active prompt to ${target.version} (${target.evalAgreement ?? "—"}% agreement).`,
      detailJson: { previous: active?.version ?? null, rollback: Boolean(rollback) },
    });

    return NextResponse.json({
      ok: true,
      message: `Switched active ${target.task} prompt to ${target.version}.`,
    });
  } catch (err) {
    console.error("prompt activate error", err);
    return NextResponse.json({ error: "Activation failed" }, { status: 500 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
