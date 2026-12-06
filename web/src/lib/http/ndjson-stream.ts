/**
 * Shared real-time NDJSON streaming helper for Next.js App Router Route Handlers.
 * Each event is flushed immediately as its real backend stage finishes — zero fake timers.
 */

export type DemoPanelId = "A" | "B" | "C";

export interface DemoStreamEvent {
  type:
    | "stage"
    | "ens_resolved"
    | "signal_ready"
    | "proposal_ready"
    | "payload_injected"
    | "strategist_output"
    | "ward_result"
    | "rogue_bypass"
    | "tx_submitted"
    | "execution_confirmed"
    | "rogue_confirmed"
    | "error"
    | "done";
  panel?: DemoPanelId;
  message?: string;
  data?: Record<string, unknown>;
}

export function wantsNdjsonStream(request: Request, bodyStreamFlag?: boolean): boolean {
  if (bodyStreamFlag === true) return true;
  const accept = request.headers.get("accept") || "";
  return accept.includes("application/x-ndjson");
}

export function createNdjsonResponse(
  executor: (emit: (event: DemoStreamEvent) => void) => Promise<void>,
): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const emit = (event: DemoStreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      try {
        await executor(emit);
      } catch (err) {
        emit({
          type: "error",
          message: err instanceof Error ? err.message : "Unexpected streaming error",
        });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed by client disconnect
          }
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
