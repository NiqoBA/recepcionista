/**
 * Smoke-test structured SQL retrieval for PROP (no LLM).
 *   npx tsx scripts/test-structured-retrieval.ts
 */
import { config } from "dotenv";
import { resolve } from "path";
config({ path: resolve(process.cwd(), ".env") });

import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import {
  parseQueryFilters,
  toStructuredMatchFilters,
} from "../lib/filters";

async function main(): Promise<void> {
  const msg = "2 dormitorios en Cordón menos de 150 mil";
  const filters = parseQueryFilters(msg);
  const sf = toStructuredMatchFilters(filters);
  console.log("parsed", filters);
  console.log("structured", sf);

  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_KEY!,
    { auth: { persistSession: false } },
  );

  const siteId = "58ebecb5-658f-49bb-80d5-6304d1988995";
  const emb = await openai.embeddings.create({
    model: "text-embedding-3-small",
    input: msg,
  });

  const { data, error } = await supabase.rpc("match_chunks_filtered", {
    query_embedding: emb.data[0].embedding,
    match_site_id: siteId,
    match_count: 24,
    match_threshold: 0.15,
    ...sf,
  });

  if (error) {
    console.error("RPC error", error);
    process.exit(1);
  }

  const uniq = new Map<string, (typeof data)[number]>();
  for (const r of data ?? []) {
    if (!uniq.has(r.source_url)) uniq.set(r.source_url, r);
  }

  console.log("unique fichas", uniq.size);
  for (const r of uniq.values()) {
    const meta = (r.metadata ?? {}) as Record<string, unknown>;
    const precio = Number(meta.precio_usd);
    const dorms = Number(meta.dormitorios);
    const barrio = String(meta.barrio ?? "");
    const ok =
      barrio.toLowerCase().includes("cord") &&
      dorms === 2 &&
      precio <= 150000;
    console.log({
      ok,
      sku: meta.sku,
      barrio: meta.barrio,
      precio_usd: meta.precio_usd,
      dormitorios: meta.dormitorios,
      sim: Number(r.similarity).toFixed(3),
      title: String(meta.title ?? "").slice(0, 70),
    });
    if (!ok) {
      console.error("FAIL: result violates hard filters");
      process.exit(1);
    }
  }

  // Contrast: how many Cordón 2-dorm would match WITHOUT price cap?
  const { data: wider } = await supabase.rpc("match_chunks_filtered", {
    query_embedding: emb.data[0].embedding,
    match_site_id: siteId,
    match_count: 24,
    match_threshold: 0.15,
    filter_barrio: "cordon",
    filter_dormitorios: 2,
    filter_precio_min: null,
    filter_precio_max: null,
    filter_operacion: null,
  });
  const widerUrls = new Set((wider ?? []).map((r: { source_url: string }) => r.source_url));
  console.log(
    `contrast: cordon+2dorm without price cap → ${widerUrls.size} fichas (with <=150k → ${uniq.size})`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
