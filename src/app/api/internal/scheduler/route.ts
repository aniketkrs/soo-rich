import { withSheetRoute } from "@/db/sheets";
import { authorizedSchedulerRequest, getSchedulerConfig } from "@/lib/services/scheduler-auth";
import { ownerNuggetsNeedTick, runScheduledNuggets } from "@/lib/services/scheduler";
import { planFollowUps, runFollowUps } from "@/lib/services/follow-ups";
import { realEmailOn } from "@/lib/email/local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
const headers = {"Cache-Control":"no-store"};

// Not an open cron endpoint: no browser calls, parameters, lead selection, or public data.
// The dedicated signed server request is the only privileged route through the proxy.
export async function POST(request: Request) {
  const config=getSchedulerConfig();
  if(!config || !authorizedSchedulerRequest(request, config.secret)) return Response.json({error:"Not found"},{status:404,headers});
  if(!realEmailOn()) return Response.json({error:"Delivery not configured"},{status:503,headers});
  // `done` makes the installed trigger remove itself. Later sign-ups still need it, so it stays false.
  const idle={queued:0,sent:0,skipped:0,attempted:0,done:false};
  // Most ticks find nothing due. Checking first keeps them from taking the write lease signups need.
  const check=await withSheetRoute(false,async()=>Response.json({work:await ownerNuggetsNeedTick(config)||(await planFollowUps()).length>0}));
  if(!check.ok)return check;
  if(!(await check.json()).work)return Response.json(idle,{headers});
  return withSheetRoute(true,async()=>{
    const nuggets=await runScheduledNuggets({config}),followUps=await runFollowUps();
    return Response.json({
      queued:nuggets.queued,done:false,
      sent:nuggets.sent+followUps.sent,skipped:nuggets.skipped+followUps.skipped,attempted:nuggets.attempted+followUps.attempted,
    },{headers});
  });
}
