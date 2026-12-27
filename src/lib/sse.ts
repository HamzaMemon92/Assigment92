export type SseEventName =
  | "status"
  | "plan"
  | "tool_start"
  | "tool_done"
  | "fallback"
  | "delta"
  | "done"
  | "error";

const encoder = new TextEncoder();

export function encodeSseEvent(event: SseEventName, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export interface SseWriter {
  send: (event: SseEventName, data: unknown) => void;
}

export function createSseResponse(
  executor: (writer: SseWriter) => Promise<void>
): Response {
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const safeSend = (event: SseEventName, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encodeSseEvent(event, data));
        } catch {
          closed = true;
        }
      };

      try {
        await executor({ send: safeSend });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unexpected stream failure.";
        safeSend("error", { error: message, code: "STREAM_ERROR" });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed by client abort
          }
        }
      }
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

export interface SseConsumerHandlers<TDone = unknown> {
  onStatus?: (payload: { stage: string; message: string }) => void;
  onPlan?: (payload: {
    calls: Array<{ kind: "platform" | "mcp"; name: string }>;
  }) => void;
  onToolStart?: (payload: {
    stepIndex: number;
    kind: "platform" | "mcp";
    toolName: string;
  }) => void;
  onToolDone?: (payload: unknown) => void;
  onFallback?: (payload: {
    from: string;
    to: string;
    reason: string;
  }) => void;
  onDelta?: (payload: { text: string }) => void;
  onDone?: (payload: TDone) => void;
  onError?: (payload: { error: string; code?: string; hint?: string }) => void;
}

export async function consumeSseResponse<TDone = unknown>(
  response: Response,
  handlers: SseConsumerHandlers<TDone>
): Promise<void> {
  if (!response.body) {
    throw new Error("Server returned an empty stream body.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/);
    let eventName: SseEventName = "delta";
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim() as SseEventName;
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");
    let parsed: unknown = rawData;
    try {
      parsed = JSON.parse(rawData) as unknown;
    } catch {
      // Keep raw string if not JSON
    }

    switch (eventName) {
      case "status":
        handlers.onStatus?.(parsed as { stage: string; message: string });
        break;
      case "plan":
        handlers.onPlan?.(
          parsed as { calls: Array<{ kind: "platform" | "mcp"; name: string }> }
        );
        break;
      case "tool_start":
        handlers.onToolStart?.(
          parsed as {
            stepIndex: number;
            kind: "platform" | "mcp";
            toolName: string;
          }
        );
        break;
      case "tool_done":
        handlers.onToolDone?.(parsed);
        break;
      case "fallback":
        handlers.onFallback?.(
          parsed as { from: string; to: string; reason: string }
        );
        break;
      case "delta":
        handlers.onDelta?.(parsed as { text: string });
        break;
      case "done":
        handlers.onDone?.(parsed as TDone);
        break;
      case "error":
        handlers.onError?.(
          parsed as { error: string; code?: string; hint?: string }
        );
        break;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.search(/\r?\n\r?\n/);
    while (boundary !== -1) {
      const frame = buffer.slice(0, boundary);
      const match = buffer.slice(boundary).match(/^\r?\n\r?\n/);
      buffer = buffer.slice(boundary + (match ? match[0].length : 2));
      if (frame.trim()) {
        dispatchFrame(frame);
      }
      boundary = buffer.search(/\r?\n\r?\n/);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    dispatchFrame(buffer.trim());
  }
}
