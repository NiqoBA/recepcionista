import { EMBEDDING_MODEL, getChatClient, getChatModelName, getOpenAI } from "@/lib/ai";
import {
  applyTitleDisambiguation,
  extractPrimaryPriceLabel,
  filterCitationsByPriceMatch,
  formatPriceLabel,
} from "@/lib/citation-guard";
import {
  CitationStripper,
  extractContactInfo,
  stripMarkdownLinksAndBareUrls,
} from "@/lib/chat-utils";
import {
  applyHardFilters,
  extractPriceFromContent,
  hasActiveStructuredFilters,
  parseQueryFilters,
  toStructuredMatchFilters,
  type RankedChunk,
} from "@/lib/filters";
import {
  buildPinnedFromRefs,
  EMPTY_PINNED,
  parsePinnedContext,
  shouldExpirePin,
  type PinnedContextState,
} from "@/lib/pinned-context";
import { buildSystemPrompt, formatContextBlock } from "@/lib/prompts";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * MVP CORS: allow any origin so the embeddable widget can call /api/chat
 * from a customer site or local test.html.
 *
 * TODO(production): replace Access-Control-Allow-Origin: * with validation of
 * the request Origin header against domains registered in the `sites` table
 * for the given tenant_id. Do not ship wildcard CORS to production.
 */
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

interface ChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  tenant_id: string;
  message: string;
  session_id: string;
  history?: ChatHistoryItem[];
}

interface ReferencedProperty {
  title: string;
  url: string;
  price?: string;
  thumbnail_url: null;
}

function sseData(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function chatDebug(...args: unknown[]): void {
  if (process.env.DEBUG_CHAT === "true") {
    console.log("[chat:debug]", ...args);
  }
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/\s*[–—|-]\s*Uruguargen.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function POST(req: Request): Promise<Response> {
  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const { tenant_id, message, session_id, history } = body;
  if (!tenant_id || !message?.trim() || !session_id) {
    return jsonResponse(
      { error: "tenant_id, message and session_id are required" },
      400,
    );
  }

  const supabase = getSupabaseAdmin();
  const openai = getOpenAI();
  const chat = getChatClient();
  const chatModel = getChatModelName();

  // Resolve tenant + primary site
  const { data: tenant, error: tenantErr } = await supabase
    .from("tenants")
    .select("id, name")
    .eq("id", tenant_id)
    .single();
  if (tenantErr || !tenant) {
    return jsonResponse({ error: "tenant not found" }, 404);
  }

  const { data: site, error: siteErr } = await supabase
    .from("sites")
    .select("id, url, vertical, has_structured_metadata")
    .eq("tenant_id", tenant_id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (siteErr || !site) {
    return jsonResponse({ error: "no site for tenant" }, 404);
  }

  // Conversation upsert + load pin state
  const { data: existingConv } = await supabase
    .from("conversations")
    .select("id, pinned_context, user_turn_count")
    .eq("tenant_id", tenant_id)
    .eq("session_id", session_id)
    .maybeSingle();

  let conversationId = existingConv?.id as string | undefined;
  let pinned = parsePinnedContext(existingConv?.pinned_context);
  let userTurnCount = (existingConv?.user_turn_count as number | undefined) ?? 0;

  if (!conversationId) {
    const { data: created, error: convErr } = await supabase
      .from("conversations")
      .insert({
        tenant_id,
        session_id,
        status: "active",
        visitor_meta: {},
        pinned_context: EMPTY_PINNED,
        user_turn_count: 0,
      })
      .select("id, pinned_context, user_turn_count")
      .single();
    if (convErr || !created) {
      return jsonResponse(
        { error: `failed to create conversation: ${convErr?.message}` },
        500,
      );
    }
    conversationId = created.id as string;
    pinned = parsePinnedContext(created.pinned_context);
    userTurnCount = (created.user_turn_count as number) ?? 0;
  }

  // Persist user message + bump turn counter
  userTurnCount += 1;
  const { error: userMsgErr } = await supabase.from("messages").insert({
    conversation_id: conversationId,
    role: "user",
    content: message.trim(),
  });
  if (userMsgErr) {
    return jsonResponse(
      { error: `failed to save user message: ${userMsgErr.message}` },
      500,
    );
  }
  await supabase
    .from("conversations")
    .update({ user_turn_count: userTurnCount })
    .eq("id", conversationId);

  // --- Retrieval ---
  const filters = parseQueryFilters(message);
  const structuredFilters = toStructuredMatchFilters(filters);
  const useStructuredSql =
    site.has_structured_metadata === true &&
    filters.hasHardFilters &&
    hasActiveStructuredFilters(structuredFilters);

  // Over-fetch when excluding hubs / applying filters so we still have enough property chunks
  const matchCount = filters.hasHardFilters ? 24 : 6;

  const embedRes = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: message.trim(),
  });
  const queryEmbedding = embedRes.data[0]?.embedding;
  if (!queryEmbedding) {
    return jsonResponse({ error: "embedding failed" }, 500);
  }

  let matched: unknown[] | null = null;
  let matchErr: { message: string } | null = null;

  if (useStructuredSql) {
    // PROP (and similar): hard-filter on metadata jsonb in SQL, then semantic rank
    chatDebug("retrieval=structured_sql", structuredFilters);
    const res = await supabase.rpc("match_chunks_filtered", {
      query_embedding: queryEmbedding,
      match_site_id: site.id,
      match_count: matchCount,
      match_threshold: 0.15,
      ...structuredFilters,
    });
    matched = res.data as unknown[] | null;
    matchErr = res.error;
  } else {
    // Uruguargen (and sites without structured metadata): semantic only
    chatDebug("retrieval=semantic_then_text_filter");
    const res = await supabase.rpc("match_chunks", {
      query_embedding: queryEmbedding,
      match_site_id: site.id,
      match_count: matchCount,
      match_threshold: 0.25,
      filter_metadata: {},
    });
    matched = res.data as unknown[] | null;
    matchErr = res.error;
  }

  if (matchErr) {
    return jsonResponse(
      {
        error: `match_chunks${useStructuredSql ? "_filtered" : ""} failed: ${matchErr.message}`,
      },
      500,
    );
  }

  const semantic: RankedChunk[] = (
    (matched ?? []) as Array<{
      id: string;
      content: string;
      source_url: string;
      metadata: Record<string, unknown>;
      similarity: number;
    }>
  ).map((row) => ({
    id: row.id,
    content: row.content,
    source_url: row.source_url,
    metadata: row.metadata ?? {},
    similarity: row.similarity,
  }));

  function pageTypeOf(c: RankedChunk): string {
    const raw = c.metadata.page_type;
    return typeof raw === "string" ? raw : "institutional";
  }

  // Property-seeking queries: drop hubs (listing index pages) — they pollute titles
  let retrievalPool = semantic;
  if (filters.hasHardFilters) {
    retrievalPool = semantic.filter((c) => pageTypeOf(c) !== "hub");
  }

  // Post-filter only for sites WITHOUT structured metadata (Uruguargen path).
  // Structured SQL already applied exact barrio/dorms/precio — do not soften with regex.
  let pool = retrievalPool;
  if (filters.hasHardFilters && !useStructuredSql) {
    const filtered = applyHardFilters(retrievalPool, filters).filter(
      (c) => pageTypeOf(c) !== "hub",
    );
    pool = filtered.length > 0 ? filtered : retrievalPool;
  }

  chatDebug(
    `retrieval results: ${semantic.length} raw → pool ${pool.length} (structured=${useStructuredSql})`,
    pool.slice(0, 5).map((c) => ({
      sku: c.metadata.sku,
      barrio: c.metadata.barrio,
      precio_usd: c.metadata.precio_usd,
      dormitorios: c.metadata.dormitorios,
      sim: c.similarity,
      url: c.source_url,
    })),
  );

  const byUrl = new Map<string, RankedChunk>();
  for (const c of pool) {
    const prev = byUrl.get(c.source_url);
    if (!prev) {
      byUrl.set(c.source_url, c);
      continue;
    }
    // Prefer the chunk that carries the listing identity (ID de la propiedad)
    // over sidebar/"otras unidades" fragments that often rank higher semantically.
    const cPrimary = /ID\s+de\s+la\s+propiedad\s*:/i.test(c.content);
    const pPrimary = /ID\s+de\s+la\s+propiedad\s*:/i.test(prev.content);
    if (cPrimary && !pPrimary) {
      byUrl.set(c.source_url, c);
    } else if (cPrimary === pPrimary && c.similarity > prev.similarity) {
      byUrl.set(c.source_url, c);
    }
  }
  let rankedUnique = [...byUrl.values()].sort(
    (a, b) => b.similarity - a.similarity,
  );

  // Reload listing body from DB: match_chunks may return a polluted sidebar
  // fragment; prefer the chunk that contains "ID de la propiedad".
  if (rankedUnique.length > 0) {
    const urls = rankedUnique.map((c) => c.source_url);
    const { data: bodyRows } = await supabase
      .from("chunks")
      .select("id, content, source_url, metadata")
      .eq("site_id", site.id)
      .in("source_url", urls);

    const primaryByUrl = new Map<string, RankedChunk & { chunkIndex: number }>();
    for (const row of bodyRows ?? []) {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      const chunkIndex =
        typeof meta.chunk_index === "number" ? meta.chunk_index : 999;
      const candidate: RankedChunk & { chunkIndex: number } = {
        id: row.id as string,
        content: row.content as string,
        source_url: row.source_url as string,
        metadata: meta,
        similarity: 0,
        chunkIndex,
      };
      const prev = primaryByUrl.get(candidate.source_url);
      const cPrimary = /ID\s+de\s+la\s+propiedad\s*:/i.test(candidate.content);
      const pPrimary = prev
        ? /ID\s+de\s+la\s+propiedad\s*:/i.test(prev.content)
        : false;
      if (!prev) {
        primaryByUrl.set(candidate.source_url, candidate);
      } else if (cPrimary && !pPrimary) {
        primaryByUrl.set(candidate.source_url, candidate);
      } else if (cPrimary === pPrimary && candidate.chunkIndex < prev.chunkIndex) {
        primaryByUrl.set(candidate.source_url, candidate);
      }
    }

    rankedUnique = rankedUnique.map((c) => {
      const primary = primaryByUrl.get(c.source_url);
      if (!primary) return c;
      return {
        ...c,
        id: primary.id,
        content: primary.content,
        metadata: {
          ...primary.metadata,
          title:
            typeof primary.metadata.title === "string"
              ? primary.metadata.title
              : c.metadata.title,
        },
      };
    });
  }

  // Load pinned fichas from previous turns (server-side continuity)
  const pinnedChunks: RankedChunk[] = [];
  const pinnedUrls = pinned.items.map((i) => i.source_url).filter(Boolean);
  if (pinnedUrls.length > 0) {
    const { data: pinnedRows } = await supabase
      .from("chunks")
      .select("id, content, source_url, metadata")
      .eq("site_id", site.id)
      .in("source_url", pinnedUrls);

    // One representative chunk per URL (prefer lowest chunk_index)
    const bestByUrl = new Map<string, RankedChunk & { chunkIndex: number }>();
    for (const row of pinnedRows ?? []) {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      const chunkIndex =
        typeof meta.chunk_index === "number" ? meta.chunk_index : 999;
      const candidate: RankedChunk & { chunkIndex: number } = {
        id: row.id as string,
        content: row.content as string,
        source_url: row.source_url as string,
        metadata: meta,
        similarity: 1, // treat as highly relevant for follow-ups
        chunkIndex,
      };
      const prev = bestByUrl.get(candidate.source_url);
      if (!prev || candidate.chunkIndex < prev.chunkIndex) {
        bestByUrl.set(candidate.source_url, candidate);
      }
    }
    // Preserve pin order from pinned.items
    for (const item of pinned.items) {
      const c = bestByUrl.get(item.source_url);
      if (c) {
        pinnedChunks.push({
          id: c.id,
          content: c.content,
          source_url: c.source_url,
          metadata: {
            ...c.metadata,
            title:
              typeof c.metadata.title === "string" ? c.metadata.title : item.title,
          },
          similarity: c.similarity,
        });
      }
    }
  }

  // ONE context array: pins first, then semantic; dedupe by source_url (pin wins)
  const merged: RankedChunk[] = [];
  const seenUrl = new Set<string>();
  for (const c of [...pinnedChunks, ...rankedUnique]) {
    if (seenUrl.has(c.source_url)) continue;
    seenUrl.add(c.source_url);
    merged.push(c);
    if (merged.length >= 6) break;
  }

  interface ContextSlot {
    n: number; // 1-based, baked in — never reassigned
    title: string;
    promptTitle: string;
    source_url: string;
    content: string;
    price?: string;
    page_type: string;
    chunk_id: string;
  }

  const contextSlots: ContextSlot[] = applyTitleDisambiguation(
    merged.map((c, i) => {
      const content = c.content;
      const price =
        extractPriceFromContent(content) ??
        extractPrimaryPriceLabel(content) ??
        formatPriceLabel(content);
      return {
        n: i + 1,
        title: cleanTitle(
          typeof c.metadata.title === "string" ? c.metadata.title : c.source_url,
        ),
        source_url: c.source_url,
        content,
        price,
        page_type: pageTypeOf(c),
        chunk_id: c.id,
      };
    }),
  );
  const k = contextSlots.length;

  chatDebug(
    "contextSlots:",
    contextSlots.map((s) => ({
      n: s.n,
      page_type: s.page_type,
      pinned: pinnedUrls.includes(s.source_url),
      title: s.title,
      promptTitle: s.promptTitle,
      url: s.source_url,
    })),
  );
  chatDebug("pinned_state:", {
    userTurnCount,
    pinned_at: pinned.pinned_at_user_turn,
    items: pinned.items.map((i) => i.source_url),
  });

  const systemPrompt = buildSystemPrompt(
    tenant.name as string,
    formatContextBlock(contextSlots),
  );

  const prior: ChatHistoryItem[] = (history ?? [])
    .filter((h) => h.role === "user" || h.role === "assistant")
    .slice(-12)
    .map((h) => ({ role: h.role, content: h.content }));

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: systemPrompt },
    ...prior,
    { role: "user", content: message.trim() },
  ];

  let stream: Awaited<ReturnType<typeof chat.chat.completions.create>>;
  try {
    stream = await chat.chat.completions.create({
      model: chatModel,
      messages,
      stream: true,
      temperature: 0.4,
    });
  } catch (err) {
    const status =
      typeof err === "object" &&
      err !== null &&
      "status" in err &&
      typeof (err as { status: unknown }).status === "number"
        ? (err as { status: number }).status
        : 502;
    const msg = err instanceof Error ? err.message : String(err);
    return jsonResponse(
      {
        error: "chat_request_failed",
        detail: msg,
        model: chatModel,
        provider: process.env.CHAT_MODEL_PROVIDER ?? "openai",
      },
      status >= 400 && status < 600 ? status : 502,
    );
  }

  const stripper = new CitationStripper();
  let cleanAssistant = "";
  const encoder = new TextEncoder();

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(sseData(payload)));
      };

      try {
        send({ type: "meta", conversation_id: conversationId, filters });

        let rawAssistant = "";
        for await (const part of stream) {
          const delta = part.choices[0]?.delta?.content;
          if (!delta) continue;
          rawAssistant += delta;
          const visible = stripper.push(delta);
          if (visible) {
            cleanAssistant += visible;
            send({ type: "token", content: visible });
          }
        }

        const tail = stripper.flush();
        if (tail) {
          cleanAssistant += tail;
          send({ type: "token", content: tail });
        }

        cleanAssistant = stripMarkdownLinksAndBareUrls(
          cleanAssistant.replace(/\s{2,}/g, " ").trim(),
        );

        const citedRaw = [...stripper.cited].sort((a, b) => a - b);
        chatDebug("raw_assistant_before_strip:", rawAssistant);
        chatDebug("cited_indices_raw:", citedRaw);

        const { accepted: citedOk, rejected: citationRejected } =
          filterCitationsByPriceMatch(rawAssistant, contextSlots, citedRaw);
        if (citationRejected.length > 0) {
          console.warn(
            "[chat:warning] citation_price_mismatch",
            citationRejected.map((r) => ({
              n: r.n,
              price: r.price,
              url: r.url,
            })),
          );
        }

        chatDebug(
          "cited_resolved:",
          citedOk
            .filter((idx) => idx >= 1 && idx <= k)
            .map((idx) => {
              const slot = contextSlots.find((s) => s.n === idx);
              return slot
                ? { n: slot.n, title: slot.title.slice(0, 80) }
                : { n: idx, title: "(missing slot)" };
            }),
        );

        // Resolve ONLY against contextSlots (same array + baked-in n as the prompt)
        const referenced_properties: ReferencedProperty[] = [];
        const seenUrls = new Set<string>();
        for (const idx of citedOk) {
          if (idx < 1 || idx > k) continue;
          const slot = contextSlots.find((s) => s.n === idx);
          if (!slot || seenUrls.has(slot.source_url)) continue;
          seenUrls.add(slot.source_url);
          referenced_properties.push({
            title: slot.title,
            url: slot.source_url,
            price: slot.price,
            thumbnail_url: null,
          });
        }

        chatDebug(
          "referenced_properties:",
          referenced_properties.map((p) => ({
            title: p.title.slice(0, 80),
            url: p.url,
          })),
        );

        // Update pinned_context for follow-up continuity (server-side)
        let nextPinned: PinnedContextState = pinned;
        if (referenced_properties.length > 0) {
          const chunkIdsByUrl = new Map<string, string[]>();
          for (const slot of contextSlots) {
            const list = chunkIdsByUrl.get(slot.source_url) ?? [];
            list.push(slot.chunk_id);
            chunkIdsByUrl.set(slot.source_url, list);
          }
          nextPinned = buildPinnedFromRefs(
            referenced_properties,
            chunkIdsByUrl,
            userTurnCount,
          );
        } else if (shouldExpirePin(pinned, userTurnCount)) {
          nextPinned = { ...EMPTY_PINNED, items: [] };
        }

        if (JSON.stringify(nextPinned) !== JSON.stringify(pinned)) {
          await supabase
            .from("conversations")
            .update({ pinned_context: nextPinned })
            .eq("id", conversationId);
          chatDebug("pinned_context_updated:", {
            expire: referenced_properties.length === 0,
            items: nextPinned.items.map((i) => i.source_url),
            pinned_at_user_turn: nextPinned.pinned_at_user_turn,
          });
        }

        // Persist assistant message (clean text)
        await supabase.from("messages").insert({
          conversation_id: conversationId,
          role: "assistant",
          content: cleanAssistant,
        });

        // Lead detection from latest user turn (+ optional name in same message)
        const contact = extractContactInfo(message);
        if (contact && (contact.email || contact.phone)) {
          await supabase.from("leads").insert({
            conversation_id: conversationId,
            name: contact.name ?? null,
            email: contact.email ?? null,
            phone: contact.phone ?? null,
            notes: "auto-captured from chat",
          });
        }

        // Bump tenant message count (user + assistant)
        const { data: trow } = await supabase
          .from("tenants")
          .select("message_count")
          .eq("id", tenant_id)
          .single();
        if (trow) {
          await supabase
            .from("tenants")
            .update({ message_count: (trow.message_count as number) + 2 })
            .eq("id", tenant_id);
        }

        send({ type: "done", referenced_properties });
        controller.close();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        send({ type: "error", error: msg });
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      ...CORS_HEADERS,
    },
  });
}
