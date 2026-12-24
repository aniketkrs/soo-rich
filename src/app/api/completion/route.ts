import { withSheetRoute } from "@/db/sheets";
import { countQuizCompletion } from "@/lib/services/pipeline";

/** For people who finish the quiz without saving. A signup carries its own count, so it never queues behind this. */
async function handlePOST() {
  await countQuizCompletion();
  return Response.json({ ok: true });
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
