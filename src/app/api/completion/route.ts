import { withSheetRoute } from "@/db/sheets";
import {ensureDbReady,schema} from "@/db";
import {eq,sql} from "drizzle-orm";
import {getSystemThresholds} from "@/lib/services/pipeline";
async function handlePOST(){
 await getSystemThresholds();
 const db=await ensureDbReady();
 await db.update(schema.systemConfig).set({valueJson:sql`jsonb_build_object('completions',(value_json->>'completions')::int+1)`}).where(eq(schema.systemConfig.key,"quiz_stats"));
 return Response.json({ok:true});
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
