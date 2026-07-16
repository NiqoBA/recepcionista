import type { PropertyCard } from "./ui";

export interface ChatStreamHandlers {
  onMeta?: (meta: { conversation_id?: string; filters?: unknown }) => void;
  onToken: (token: string) => void;
  /** Called exactly once when the server sends `done` (or never, if the stream fails). */
  onDone: (cards: PropertyCard[]) => void;
}

export interface SendChatArgs {
  apiBase: string;
  tenantId: string;
  sessionId: string;
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  signal?: AbortSignal;
  handlers: ChatStreamHandlers;
}

interface SseEvent {
  type?: string;
  content?: string;
  referenced_properties?: Array<{
    title: string;
    url: string;
    price?: string;
    thumbnail_url?: string | null;
  }>;
  conversation_id?: string;
  filters?: unknown;
  error?: string;
}

function parseSseChunk(
  buffer: string,
): { events: SseEvent[]; rest: string } {
  const events: SseEvent[] = [];
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";

  for (const block of parts) {
    const dataLine = block
      .split("\n")
      .map((l) => l.trimEnd())
      .find((l) => l.startsWith("data:"));
    if (!dataLine) continue;
    const payload = dataLine.replace(/^data:\s?/, "");
    if (!payload || payload === "[DONE]") continue;
    try {
      events.push(JSON.parse(payload) as SseEvent);
    } catch {
      /* ignore malformed frames */
    }
  }

  return { events, rest };
}

function toCards(
  props: SseEvent["referenced_properties"],
): PropertyCard[] {
  if (!props?.length) return [];
  return props.map((p) => ({
    title: p.title,
    url: p.url,
    price: p.price,
  }));
}

/**
 * POST /api/chat and consume SSE.
 * - meta → onMeta
 * - token → onToken (incremental)
 * - done → onDone(cards) exactly once when referenced_properties arrive
 *
 * Throws on HTTP/network/stream errors so the caller can appendError + setBusy(false).
 */
export async function sendChatMessage(args: SendChatArgs): Promise<void> {
  // Empty apiBase → relative /api/chat (same origin). Explicit base for
  // cross-origin embeds on customer domains.
  const base = args.apiBase.replace(/\/$/, "");
  const url = base ? `${base}/api/chat` : "/api/chat";

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: args.signal,
    body: JSON.stringify({
      tenant_id: args.tenantId,
      session_id: args.sessionId,
      message: args.message,
      history: args.history,
    }),
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string; detail?: string };
      detail = body.detail ?? body.error ?? detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }

  if (!res.body) {
    throw new Error("Respuesta vacía del servidor");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawDone = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseChunk(buffer);
      buffer = parsed.rest;

      for (const ev of parsed.events) {
        if (ev.type === "meta") {
          args.handlers.onMeta?.({
            conversation_id: ev.conversation_id,
            filters: ev.filters,
          });
          continue;
        }
        if (ev.type === "token" && typeof ev.content === "string") {
          args.handlers.onToken(ev.content);
          continue;
        }
        if (ev.type === "done") {
          sawDone = true;
          args.handlers.onDone(toCards(ev.referenced_properties));
          continue;
        }
        if (ev.type === "error") {
          throw new Error(ev.error ?? "Error en el stream");
        }
      }
    }

    // Flush trailing buffer (some proxies omit final blank line)
    if (buffer.trim()) {
      const parsed = parseSseChunk(buffer + "\n\n");
      for (const ev of parsed.events) {
        if (ev.type === "token" && typeof ev.content === "string") {
          args.handlers.onToken(ev.content);
        } else if (ev.type === "done") {
          sawDone = true;
          args.handlers.onDone(toCards(ev.referenced_properties));
        } else if (ev.type === "error") {
          throw new Error(ev.error ?? "Error en el stream");
        }
      }
    }

    if (!sawDone) {
      // Connection closed without a done event — treat as incomplete stream
      throw new Error("La respuesta se cortó antes de terminar");
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }
}
