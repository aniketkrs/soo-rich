import { withSheetRoute, withSheetScope, sheetsEnabled } from "@/db/sheets";
import { NextResponse, after } from "next/server";
import { LeadSubmitSchema } from "@/lib/domain/schemas";
import { listLeadsForDashboard, processLeadSubmission, retryLeadAi } from "@/lib/services/pipeline";
import { ensureDbReady, schema } from "@/db";
import { eq } from "drizzle-orm";
import { buildMe } from "@/lib/services/me";

export const dynamic = "force-dynamic";

async function handleGET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const filter = searchParams.get("filter") ?? "all";
    const q = searchParams.get("q") ?? "";
    const leads = await listLeadsForDashboard(filter, q);
    return NextResponse.json({ leads });
  } catch (err) {
    console.error("GET /api/leads error", err);
    return NextResponse.json({ error: "Failed to load leads" }, { status: 500 });
  }
}

const checks=new Map<string,{sum:number,until:number}>();
const attempts:number[]=[];
async function handlePOST(request: Request) {
  try {
    const body = await request.json();
    const parsed = LeadSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }
    const now=Date.now();
    while(attempts.length && attempts[0]<now-60000)attempts.shift();
    const input=parsed.data;
    if(!input.emailConsent)return NextResponse.json({error:"Please confirm consent to save this check."},{status:400});
    if(attempts.length>=4){
      const old=checks.get(input.challenge||"");
      if(!old || old.until<now || old.sum!==Number(input.solution)){
        const a=2+Math.floor(Math.random()*8),b=1+Math.floor(Math.random()*6);
        const challenge=crypto.randomUUID();
        if(checks.size>=32)checks.clear();
        checks.set(challenge,{sum:a+b,until:now+60000});
        return NextResponse.json({challenge,error:"Quick check after several entries. What is "+a+" + "+b+"?"},{status:429});
      }
      checks.delete(input.challenge!);
    }
    if(attempts.length>=9)return NextResponse.json({error:"Please wait a minute before submitting again."},{status:429});
    attempts.push(now);
    const origin = new URL(request.url).origin;
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const result = await processLeadSubmission(parsed.data, { origin, ip });
    if(process.env.NODE_ENV!=="test" && result.intent.flags.includes("ai_pending") && !result.routing.pauseMarketing){
      if (!sheetsEnabled()) after(async()=>{await retryLeadAi(result.id)}); // shared sheets: founder may explicitly retry after the saved result
    }
    // The founder (or the Mac, where the founder screens are open) gets the full result.
    // Anyone else gets only their private link and their own card, never scores, routes or flags.
    if (request.headers.get("x-soo-founder") === "1") return NextResponse.json(result, { status: 201 });
    const db = await ensureDbReady();
    const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.publicToken, result.publicToken)).limit(1);
    return NextResponse.json({ publicToken: result.publicToken, me: lead ? await buildMe(db, lead) : null }, { status: 201 });
  } catch (err) {
    console.error("POST /api/leads error", err);
    return NextResponse.json({ error: "Could not save your sleep check" }, { status: 500 });
  }
}

export async function GET(...args: Parameters<typeof handleGET>) { return withSheetRoute(false, () => handleGET(...args)); }

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
