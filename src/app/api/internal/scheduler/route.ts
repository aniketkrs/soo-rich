import { withSheetRoute } from "@/db/sheets";
import { authorizedSchedulerRequest, getSchedulerConfig } from "@/lib/services/scheduler-auth";
import { runScheduledNuggets } from "@/lib/services/scheduler";
import { realEmailOn } from "@/lib/email/local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const headers = {"Cache-Control":"no-store"};

// Not an open cron endpoint: no browser calls, parameters, lead selection, or public data.
// The dedicated signed server request is the only privileged route through the proxy.
export async function POST(request: Request) {
  const config=getSchedulerConfig();
  if(!config || !authorizedSchedulerRequest(request, config.secret)) return Response.json({error:"Not found"},{status:404,headers});
  if(!realEmailOn()) return Response.json({error:"Delivery not configured"},{status:503,headers});
  return withSheetRoute(true,async()=>Response.json(await runScheduledNuggets({config}),{headers}));
}
