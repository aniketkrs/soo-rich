import { withSheetRoute } from "@/db/sheets";
import { getFollowUpSchedule, setFollowUpSchedule, validFollowUpMinutes } from "@/lib/services/follow-ups";
import { getSchedulerConfig } from "@/lib/services/scheduler-auth";

export const dynamic = "force-dynamic";

const isFounder = (request: Request) => request.headers.get("x-soo-founder") === "1";
const signInNeeded = () => Response.json({ error: "Founder sign-in needed." }, { status: 401 });

export async function GET(request: Request) {
  if (!isFounder(request)) return signInNeeded();
  return withSheetRoute(false, async () => Response.json({ ...(await getFollowUpSchedule()), schedulerOn: getSchedulerConfig() !== null }));
}

export async function POST(request: Request) {
  if (!isFounder(request)) return signInNeeded();
  const body = await request.json().catch(() => null);
  if (typeof body?.enabled !== "boolean" || !validFollowUpMinutes(body.minutes))
    return Response.json({ error: "Choose 1 to 3 delays between 10 minutes and 24 hours, each at least 10 minutes after the one before." }, { status: 400 });
  const schedule = { enabled: body.enabled, minutes: body.minutes };
  return withSheetRoute(true, async () => { await setFollowUpSchedule(schedule); return Response.json(schedule); });
}
