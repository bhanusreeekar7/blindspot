import { NextRequest } from "next/server";
import { getSession, subscribeSession } from "@/lib/session-store";
import type { SSEPayload } from "@/types/blindspot";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = getSession(id);

  if (!session) {
    return new Response(JSON.stringify({ error: "Session not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (payload: SSEPayload) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // Stream already closed
        }
      };

      // Immediately hydrate the browser with the latest snapshot
      send({
        type: "snapshot",
        revision: session.revision,
        session,
        ts: Date.now(),
      });

      const unsubscribe = subscribeSession(id, send);

      const heartbeat = setInterval(() => {
        send({
          type: "heartbeat",
          revision: session.revision,
          ts: Date.now(),
        });
      }, 15000);

      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
