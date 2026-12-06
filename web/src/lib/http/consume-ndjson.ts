import type { DemoStreamEvent } from "./ndjson-stream";

export interface ConsumeNdjsonResult {
  receivedDone: boolean;
  receivedError: boolean;
}

/**
 * Streams newline-delimited JSON (NDJSON) events from a POST endpoint as they arrive.
 * Supports graceful cancellation via AbortSignal and detects premature disconnects.
 */
export async function consumeNdjsonStream(
  url: string,
  body: Record<string, unknown>,
  signal: AbortSignal,
  onEvent: (event: DemoStreamEvent) => void,
): Promise<ConsumeNdjsonResult> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  });

  if (!res.ok) {
    let errorMessage = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json?.error) errorMessage = json.error;
    } catch {
      // Non-JSON error body
    }
    throw new Error(errorMessage);
  }

  const contentType = res.headers.get("content-type") || "";
  if (!res.body || !contentType.includes("application/x-ndjson")) {
    // Graceful fallback if an intermediary ever returns a single JSON response
    const data = (await res.json()) as Record<string, unknown>;
    onEvent({ type: "done", data });
    return { receivedDone: true, receivedError: false };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let receivedDone = false;
  let receivedError = false;

  const dispatchLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;
    let parsed: DemoStreamEvent;
    try {
      parsed = JSON.parse(trimmed) as DemoStreamEvent;
    } catch {
      return;
    }
    if (parsed.type === "done") receivedDone = true;
    if (parsed.type === "error") receivedError = true;
    onEvent(parsed);
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIdx = buffer.indexOf("\n");
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        dispatchLine(line);
        newlineIdx = buffer.indexOf("\n");
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      dispatchLine(buffer);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore already released lock
    }
  }

  return { receivedDone, receivedError };
}
