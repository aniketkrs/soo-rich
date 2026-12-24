import { withSheetRoute } from "@/db/sheets";
import {chosen,modelLabel} from "@/lib/ai/cloud";
import { NextResponse } from "next/server";
import {
  buildSafeTemplateMessage,
  runIntentRead,
  runTwoStageClaimCheck,
} from "@/lib/ai/engine";
import {
  detectLanguage,
  inspectInputShape,
  routeLead,
} from "@/lib/domain/rules";
import { checkAiBudget, getSystemThresholds } from "@/lib/services/pipeline";
import type { ArchetypeId } from "@/lib/domain/catalog";

export const dynamic = "force-dynamic";

async function handlePOST(request: Request) {
  try {
    const body = (await request.json()) as {
      text?: string;
      archetype?: ArchetypeId;
      pincode?: string;
      testDraftForClaims?: string;
    };
    const text = body.text ?? "";
    const archetype: ArchetypeId = body.archetype ?? "overthinker";
    const started = Date.now();
    const budget = await checkAiBudget();
    const thresholds = await getSystemThresholds();

    const intentRes = await runIntentRead({
      note: text,
      archetype,
      sleepScore: 54,
      allowed:chosen(),underBudget:budget.underBudget,
    });

    const routing = routeLead({
      intentScore: intentRes.intent.intent_score,
      confidence: intentRes.intent.confidence,
      flags: intentRes.intent.flags,
      optedIn: true,
      pincode: body.pincode,
      thresholds,
    });

    const draftMessage = buildSafeTemplateMessage({
      name: "Test User",
      archetype,
      product: intentRes.intent.best_first_product,
      note: text,
      route: routing.route,
      followUpQuestion: intentRes.followUpQuestion,
    });

    const textToAudit = body.testDraftForClaims?.trim() || draftMessage.body;
    const claimRes = await runTwoStageClaimCheck({
      text: textToAudit,
      allowed:chosen(),underBudget:budget.underBudget,
    });

    if(routing.route.startsWith("blocked"))draftMessage.body="No reply. Flagged for review.";
    const shape = inspectInputShape(text);

    return NextResponse.json({
      intent: {...intentRes.intent,provider:intentRes.meta.provider??"rules"},
      routing,
      draftMessage: body.testDraftForClaims?.trim()
        ? { ...draftMessage, body: textToAudit }
        : draftMessage,
      claimCheck: claimRes.check,
      followUpQuestion: shape.followUpQuestion,
      language: detectLanguage(text),
      costUsd: Number((intentRes.meta.costUsd + claimRes.costUsd).toFixed(6)),
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    console.error("playground error", err);
    return NextResponse.json({ error: "Playground test failed" }, { status: 500 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
