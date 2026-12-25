import { NextRequest } from "next/server";
import { getHubState, subscribeHub } from "@/lib/session-bus";

export async function GET(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // Closed
        }
      };

      send({ type: "hub", state: getHubState(), ts: Date.now() });

      const unsub = subscribeHub((state) => {
        send({ type: "hub", state, ts: Date.now() });
      });

      const hb = setInterval(() => {
        send({ type: "heartbeat", ts: Date.now() });
      }, 15000);

      req.signal.addEventListener("abort", () => {
        clearInterval(hb);
        unsub();
        try {
          controller.close();
        } catch {
          // Closed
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
