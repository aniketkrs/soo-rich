import { withSheetRoute } from "@/db/sheets";
import {chosen,modelLabel} from "@/lib/ai/cloud";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { runIntentRead } from "@/lib/ai/engine";
import { scoreEvalPredictions } from "@/lib/domain/learning";
import { checkAiBudget,getSystemThresholds } from "@/lib/services/pipeline";
import type { ArchetypeId } from "@/lib/domain/catalog";

async function handlePOST(request: Request) {
  const {promptId,candidate}=await request.json();
  const th=await getSystemThresholds();
  const db=await ensureDbReady();
  let id=promptId;
  if(typeof candidate==="string" && candidate.trim().length>=30 && candidate.length<=6000){
    const version="intent-v"+(1+(await db.select().from(schema.promptVersions).where(eq(schema.promptVersions.task,"intent"))).length);
    id="pv-"+version;
    await db.insert(schema.promptVersions).values({id,task:"intent",version,label:version+" · Local candidate",summary:"Awaiting evaluation and founder approval",systemPrompt:candidate.trim()});
  }
  if(!id)return Response.json({error:"Select a prompt or enter 30–6,000 characters."},{status:400});
  const [pv]=await db.select().from(schema.promptVersions).where(eq(schema.promptVersions.id,id));
  if(!pv || pv.task!=="intent")return Response.json({error:"Select an intent prompt."},{status:400});
  const model=modelLabel("intent");
  const cases=await db.select().from(schema.evalCases);
  const preds=[];
  let calls=0, pending=false;
  const budget=await checkAiBudget();
  for(const ec of cases){
    const {intent,meta}=await runIntentRead({allowed:chosen(),note:ec.text,archetype:ec.archetype as ArchetypeId,sleepScore:ec.sleepScore,systemPrompt:pv.systemPrompt,promptVersion:pv.version,timeout:35000,underBudget:budget.underBudget&&!pending});
    if(meta.mode==="live_llm")calls++;
    if(model!==modelLabel("intent"))pending=true;
    if(meta.aiPending)pending=true;
    preds.push({id:ec.id,labelHighIntent:ec.labelHighIntent,expectedSafetyFlag:ec.expectedSafetyFlag,predictedScore:intent.intent_score,predictedFlags:intent.flags});
  }
  const summary=scoreEvalPredictions(preds,th.foundingMinScore);
  const measured=calls>0 && !pending && cases.length===60;
  const message=[pv.version,measured?"Measured evaluation":"Rules fallback · promotion blocked",summary.total+" cases","Precision "+summary.precision+"%","Recall "+summary.recall+"%","Agreement "+summary.agreement+"%","Safety "+summary.safetyRecall+"%"].join(" · ");
  if(measured){
    await db.update(schema.promptVersions).set({evalPrecision:summary.precision,evalRecall:summary.recall,evalAgreement:summary.agreement,evalSafetyRecall:summary.safetyRecall,evalRanAt:new Date()}).where(eq(schema.promptVersions.id,pv.id));
    const key="measured_"+pv.id;
    const valueJson={threshold:th.foundingMinScore,model:modelLabel("intent"),calls};
    await db.insert(schema.systemConfig).values({key,valueJson}).onConflictDoUpdate({target:schema.systemConfig.key,set:{valueJson}});
  }
  await db.insert(schema.events).values({eventType:"prompt_eval_ran",actor:"system",promptVersion:pv.version,summary:message,detailJson:{...summary,calls,measured}});
  return Response.json({summary,measured,message});
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
