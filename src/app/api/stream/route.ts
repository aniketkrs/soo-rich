import { withSheetScope, sheetsEnabled } from "@/db/sheets";
import { asc, desc, gt } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      let lastId = 0;
      try {
        const latest = await withSheetScope({write:false},async()=>{ const db = await ensureDbReady(); return await db
          .select()
          .from(schema.events)
          .orderBy(desc(schema.events.id))
          .limit(1); });
        lastId = latest[0]?.id ?? 0;
      } catch {}

      if(closed||request.signal.aborted)return;
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "connected", lastId })}\n\n`));

      const tick = async () => {
        if (closed) return;
        try {
          const fresh = await withSheetScope({write:false},async()=>{ const db = await ensureDbReady(); return await db
            .select()
            .from(schema.events)
            .where(gt(schema.events.id, lastId))
            .orderBy(asc(schema.events.id))
            .limit(50); });
          if (fresh.length > 0) {
            for (const ev of fresh) {
              lastId = Math.max(lastId, ev.id);
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    type: "event",
                    event: {
                      id: ev.id,
                      eventType: ev.eventType,
                      actor: ev.actor,
                      summary: ev.summary,
                    },
                  })}\n\n`
                )
              );
            }
          } else {
            controller.enqueue(encoder.encode(`: keepalive\n\n`));
          }
        } catch {}
      };

      const interval = setInterval(tick, sheetsEnabled() ? 12000 : 1100);
      // Close gracefully after 55s on serverless; browser EventSource auto-reconnects
      const timeout = setTimeout(() => {
        if (!closed) {
          closed = true;
          clearInterval(interval);
          try {
            controller.close();
          } catch {}
        }
      }, 55000);

      request.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(interval);
        clearTimeout(timeout);
        try {
          controller.close();
        } catch {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
