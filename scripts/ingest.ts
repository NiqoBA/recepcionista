/**
 * Standalone ingestion pipeline:
 * domain → discover URLs (sitemap-first) → extract text (Cheerio, Playwright fallback) →
 * chunk → embed (OpenAI) → store in Supabase.
 *
 * Usage:
 *   npx tsx scripts/ingest.ts --domain=ejemplo-inmobiliaria.com
 *   npx tsx scripts/ingest.ts --domain=hotel.uy --vertical=hotel
 *   npx tsx scripts/ingest.ts --domain=ejemplo.com --max-pages=50 --site-id=<uuid>
 *   npx tsx scripts/ingest.ts --domain=prop.com.uy --seeds="https://prop.com.uy/..." --tenant-name=PROP --max-pages=180
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as cheerio from "cheerio";
import { config as loadEnv } from "dotenv";
import OpenAI from "openai";
import { chromium, type Browser } from "playwright";
import { resolve } from "node:path";

loadEnv({ path: resolve(process.cwd(), ".env") });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const DEFAULT_MAX_PAGES: Record<Vertical, number> = {
  real_estate: 100,
  hotel: 15,
};

const FETCH_TIMEOUT_MS = 20_000;
const FETCH_CONCURRENCY = 4;
const FETCH_BATCH_DELAY_MS = 250;
const USER_AGENT =
  "RecepcionistaBot/0.1 (+https://niqo.local; knowledge-base ingest)";

/** ~4 chars/token heuristic used by OpenAI-ish models for Spanish/English mix */
const CHARS_PER_TOKEN = 4;
const CHUNK_MIN_TOKENS = 500;
const CHUNK_MAX_TOKENS = 800;
const CHUNK_OVERLAP_TOKENS = 100;

const MIN_USEFUL_CHARS = 300;
const SHORT_PAGE_CHARS = 800;
const MIN_SENTENCE_COUNT = 2;

const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_BATCH_SIZE = 64;

type Vertical = "real_estate" | "hotel";

// ---------------------------------------------------------------------------
// URL scoring: prioritize useful pages, demote blog/legal/noise
// ---------------------------------------------------------------------------

const PRIORITY_PATTERNS: Array<{ re: RegExp; score: number }> = [
  { re: /^\/?$/, score: 100 },
  {
    re: /\/(inmuebles|propiedad|propiedades|listing|listings|departamento|departamentos)\b/i,
    score: 95,
  },
  { re: /\/(habitacion|habitaciones|room|rooms|suite|suites|alojamiento)\b/i, score: 95 },
  { re: /propied|inmueble|listing|venta|alquiler|casa/i, score: 88 },
  { re: /habitacion|room|suite|alojamiento|accommod/i, score: 88 },
  { re: /servicio|service|amenit/i, score: 75 },
  { re: /contacto|contact/i, score: 70 },
  { re: /faq|pregunta|ayuda|help/i, score: 65 },
  { re: /nosotros|about|quienes|empresa|equipo/i, score: 55 },
  { re: /precio|tarifa|rate|reserva|booking/i, score: 50 },
  { re: /categorias|publicaciones|categoria/i, score: 45 },
];

const AVOID_PATTERNS: RegExp[] = [
  /\/(blog|news|noticias|prensa|press)\b/i,
  /\/(tag|tags|category|categories|autor|author)\b/i,
  /\/page\/\d+\b/i, // never crawl paginated hub pages (page 2+)
  /\/(privacy|privacidad|terms|terminos|tos|cookies|legal|aviso-legal)\b/i,
  /\/(login|signin|signup|register)\b/i,
  /\/(sharer\.php|pin\/create)\b/i,
  /\.(pdf|jpg|jpeg|png|gif|webp|svg|zip|mp4|css|js)(\?|$)/i,
];

/** WordPress / theme utility paths — substring match on pathname (any domain). */
const PATH_DENYLIST_SUBSTRINGS: string[] = [
  "/compare-listings",
  "/busqueda-avanzada",
  "/dashboard-",
  "/wp-login",
  "/cart",
  "/checkout",
  "/my-account",
  "/wp-admin",
  "/wp-content",
];

function isDeniedPath(pathname: string): boolean {
  const path = pathname.toLowerCase();
  return PATH_DENYLIST_SUBSTRINGS.some((s) => path.includes(s));
}

/** CPT / sitemap names that usually hold catalog detail pages */
const RELEVANT_SITEMAP_HINTS: RegExp[] = [
  /estate_property/i,
  /property/i,
  /inmueble/i,
  /listing/i,
  /room/i,
  /habitacion/i,
  /accommod/i,
  /product/i,
  /hotel/i,
];

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

interface CliArgs {
  domain: string;
  vertical: Vertical;
  siteId: string | null;
  maxPages: number;
  /** When set, discovery walks these listing seeds with ?page=N (no sitemap). */
  seeds: string[];
  /** Display name for a newly created tenant (e.g. "PROP"). */
  tenantName: string | null;
}

function parseArgs(argv: string[]): CliArgs {
  const get = (name: string): string | undefined => {
    const prefixed = argv.find((a) => a.startsWith(`--${name}=`));
    if (prefixed) return prefixed.slice(name.length + 3);
    const idx = argv.indexOf(`--${name}`);
    if (idx >= 0 && argv[idx + 1] && !argv[idx + 1].startsWith("--")) {
      return argv[idx + 1];
    }
    return undefined;
  };

  const domainRaw = get("domain");
  if (!domainRaw) {
    console.error(
      "Usage: npx tsx scripts/ingest.ts --domain=ejemplo.com [--vertical=real_estate|hotel] [--max-pages=N] [--site-id=uuid] [--seeds=url1,url2] [--tenant-name=NAME]",
    );
    process.exit(1);
  }

  const vertical = (get("vertical") ?? "real_estate") as Vertical;
  if (vertical !== "real_estate" && vertical !== "hotel") {
    console.error("--vertical must be real_estate or hotel");
    process.exit(1);
  }

  const seedsRaw = get("seeds");
  const seeds = seedsRaw
    ? seedsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const maxPagesRaw = get("max-pages");
  const maxPages = maxPagesRaw
    ? Number.parseInt(maxPagesRaw, 10)
    : seeds.length > 0
      ? 180
      : DEFAULT_MAX_PAGES[vertical];
  if (!Number.isFinite(maxPages) || maxPages < 1) {
    console.error("--max-pages must be a positive integer");
    process.exit(1);
  }

  return {
    domain: normalizeDomain(domainRaw),
    vertical,
    siteId: get("site-id") ?? null,
    maxPages,
    seeds,
    tenantName: get("tenant-name") ?? null,
  };
}

function normalizeDomain(input: string): string {
  let d = input.trim().toLowerCase();
  d = d.replace(/^https?:\/\//, "");
  d = d.replace(/\/.*$/, "");
  d = d.replace(/:\d+$/, "");
  d = d.replace(/^www\./, "");
  return d;
}

function originOf(domain: string): string {
  return `https://${domain.replace(/^www\./, "")}`;
}

// ---------------------------------------------------------------------------
// Canonical URL normalization
// ---------------------------------------------------------------------------

function sameHost(url: URL, domain: string): boolean {
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const base = domain.replace(/^www\./, "").toLowerCase();
  return host === base;
}

/** Strip www, trailing slash, hash, tracking params → stable https URL. */
function canonicalizeUrl(input: string, domain: string): string | null {
  try {
    const u = new URL(input);
    if (!sameHost(u, domain)) return null;

    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    let path = u.pathname || "/";
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);

    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"].forEach(
      (p) => u.searchParams.delete(p),
    );
    const search = u.searchParams.toString();
    const qs = search ? `?${search}` : "";

    if (path === "/") return `https://${host}/${qs}`;
    return `https://${host}${path}${qs}`;
  } catch {
    return null;
  }
}

function canonicalFromHtml(html: string, fallbackUrl: string, domain: string): string {
  const $ = cheerio.load(html);
  const href = $('link[rel="canonical"]').attr("href");
  if (href) {
    const canon = canonicalizeUrl(new URL(href, fallbackUrl).toString(), domain);
    if (canon) return canon;
  }
  return canonicalizeUrl(fallbackUrl, domain) ?? fallbackUrl;
}

function scorePath(pathname: string): number | null {
  if (isDeniedPath(pathname)) return null;
  for (const avoid of AVOID_PATTERNS) {
    if (avoid.test(pathname)) return null;
  }
  let best = 20;
  for (const { re, score } of PRIORITY_PATTERNS) {
    if (re.test(pathname)) best = Math.max(best, score);
  }
  const depth = pathname.split("/").filter(Boolean).length;
  return best - Math.min(depth, 5);
}

// ---------------------------------------------------------------------------
// Concurrency helper
// ---------------------------------------------------------------------------

async function mapInBatches<T, R>(
  items: T[],
  concurrency: number,
  delayMs: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  for (let i = 0; i < items.length; i += concurrency) {
    if (i > 0) await new Promise((r) => setTimeout(r, delayMs));
    const slice = items.slice(i, i + concurrency);
    const batch = await Promise.all(
      slice.map((item, j) => fn(item, i + j)),
    );
    for (let j = 0; j < batch.length; j++) results[i + j] = batch[j];
  }
  return results;
}

// ---------------------------------------------------------------------------
// HTML → clean text
// ---------------------------------------------------------------------------

const STRIP_SELECTORS = [
  "script",
  "style",
  "noscript",
  "svg",
  "iframe",
  "canvas",
  "nav",
  "header",
  "footer",
  "aside",
  "[role='navigation']",
  "[role='banner']",
  "[role='contentinfo']",
  ".nav",
  ".navbar",
  ".menu",
  ".footer",
  ".cookie",
  ".cookies",
  "#cookie",
  ".newsletter",
  ".breadcrumb",
  ".breadcrumbs",
  ".testimonial",
  ".testimonials",
  "#testimonios",
  ".owl-carousel",
].join(", ");

/** WPResidence / common theme containers for "related listings" footers */
const SIMILAR_LISTINGS_CONTAINERS = [
  ".mylistings",
  ".similar_listings",
  ".similar-listings",
  "#similar_listings",
  "#similar-properties",
].join(", ");

const SIMILAR_HEADING_RE =
  /anuncios\s+similares|propiedades\s+similares|related\s+properties|similar\s+listings/i;

const LISTING_CARD_SELECTORS =
  ".listing_wrapper, .property_listing, .property_unit, .listing_box";

/**
 * Remove "Anuncios Similares" / related-listings blocks so their prices/titles
 * do not contaminate the primary property chunk.
 *
 * Layer 1: known CMS/theme container selectors.
 * Layer 2: heading class/text match → climb to ancestor that wraps heading + cards.
 */
function stripSimilarListings($: cheerio.CheerioAPI): void {
  // Layer 1 — drop whole known wrappers (heading + cards)
  $(SIMILAR_LISTINGS_CONTAINERS).remove();

  // Layer 2 — orphan headings (class or synonym text): climb to shared ancestor
  const headings = $(
    "h1, h2, h3, h4, h5, h6, .agent_listings_title_similar",
  ).toArray();
  for (const el of headings) {
    const $heading = $(el);
    if ($heading.closest("html").length === 0) continue;

    const byClass = $heading.is(".agent_listings_title_similar");
    const text = normalizeWhitespace($heading.text());
    if (!byClass && !SIMILAR_HEADING_RE.test(text)) continue;

    const container = findSimilarListingsContainer($, $heading);
    if (container) container.remove();
  }
}

/**
 * From a similar-listings heading, find the ancestor that wraps heading + cards
 * (not just the heading or its immediate next sibling).
 */
function findSimilarListingsContainer(
  $: cheerio.CheerioAPI,
  $heading: ReturnType<cheerio.CheerioAPI>,
): ReturnType<cheerio.CheerioAPI> | null {
  let $node = $heading.parent();
  for (let depth = 0; depth < 8 && $node.length; depth++) {
    const tag = ($node.prop("tagName") as string | undefined)?.toLowerCase();
    if (!tag || tag === "body" || tag === "html") break;

    if ($node.find(LISTING_CARD_SELECTORS).length >= 1) {
      return $node;
    }
    $node = $node.parent();
  }

  // Heuristic: climb 2–3 levels; remove if that node holds multiple other-ficha signals
  let $climb = $heading.parent();
  for (let i = 0; i < 3 && $climb.length; i++) {
    const tag = ($climb.prop("tagName") as string | undefined)?.toLowerCase();
    if (!tag || tag === "body" || tag === "html") break;

    const otherLinks = $climb.find(
      "a[href*='/inmuebles/'], a[href*='/property'], a[href*='/propiedad']",
    ).length;
    const priceNodes = $climb.find(
      ".price_label, .listing_unit_price_wrapper, .price, [class*='price']",
    ).length;

    if (otherLinks >= 2 || (otherLinks >= 1 && priceNodes >= 1)) {
      return $climb;
    }
    $climb = $climb.parent();
  }

  return null;
}

function extractCleanText(html: string): {
  title: string;
  text: string;
  spaRootChars: number;
} {
  const $ = cheerio.load(html);
  const title = $("title").first().text().replace(/\s+/g, " ").trim();

  const spaSelectors = ["#__next", "#root", "#app", "#__nuxt"];
  let spaRootChars = 0;
  for (const sel of spaSelectors) {
    const el = $(sel).first();
    if (el.length) {
      spaRootChars = Math.max(
        spaRootChars,
        normalizeWhitespace(el.text()).length,
      );
    }
  }

  stripSimilarListings($);
  $(STRIP_SELECTORS).remove();

  const mainCandidates = [
    "main",
    "[role='main']",
    "article",
    "#content",
    ".content",
    ".single-content",
    ".entry-content",
    "body",
  ];
  let raw = "";
  for (const sel of mainCandidates) {
    const el = $(sel).first();
    if (el.length) {
      raw = el.text();
      if (normalizeWhitespace(raw).length >= MIN_USEFUL_CHARS) break;
    }
  }

  return {
    title,
    text: normalizeWhitespace(raw),
    spaRootChars,
  };
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// Structured property metadata (JSON-LD + visible text fallbacks)
// ---------------------------------------------------------------------------

interface PropertyStructuredMeta {
  precio_usd?: number;
  sku?: string;
  barrio?: string;
  tipo_operacion?: "venta" | "alquiler";
  dormitorios?: number;
  banos?: number;
  m2?: number;
}

type JsonLdNode = Record<string, unknown>;

function asJsonLdArray(raw: unknown): JsonLdNode[] {
  if (Array.isArray(raw)) {
    return raw.filter(
      (x): x is JsonLdNode => typeof x === "object" && x !== null && !Array.isArray(x),
    );
  }
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    return [raw as JsonLdNode];
  }
  return [];
}

function parseJsonLdBlocks(html: string): JsonLdNode[] {
  const $ = cheerio.load(html);
  const nodes: JsonLdNode[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text().trim();
    if (!raw) return;
    try {
      nodes.push(...asJsonLdArray(JSON.parse(raw) as unknown));
    } catch {
      /* ignore malformed JSON-LD */
    }
  });
  return nodes;
}

function jsonLdType(node: JsonLdNode): string {
  const t = node["@type"];
  if (typeof t === "string") return t;
  if (Array.isArray(t) && typeof t[0] === "string") return t[0];
  return "";
}

function parseUsdPrice(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const cleaned = value.replace(/[^\d.]/g, "");
    const n = Number.parseFloat(cleaned);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return undefined;
}

function barrioFromBreadcrumb(nodes: JsonLdNode[]): string | undefined {
  const crumb = nodes.find((n) => jsonLdType(n) === "BreadcrumbList");
  if (!crumb) return undefined;
  const items = crumb.itemListElement;
  if (!Array.isArray(items)) return undefined;

  const names: string[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null) continue;
    const name = (item as JsonLdNode).name;
    if (typeof name === "string" && name.trim()) names.push(name.trim());
  }

  // Typical PROP trail: Inicio › Comprar/Alquilar › Montevideo › Barrio › Tipo › …
  const skip = /^(inicio|home|comprar|alquilar|venta|alquiler|montevideo|uruguay|apartamento|casa|local|terreno|oficina)$/i;
  for (let i = 0; i < names.length; i++) {
    if (i >= 3 && !skip.test(names[i])) return names[i];
  }
  // Fallback: 4th crumb (1-indexed position 4)
  if (names.length >= 4 && !skip.test(names[3])) return names[3];
  return undefined;
}

function extractPropertyMetaFromJsonLd(html: string): PropertyStructuredMeta {
  const nodes = parseJsonLdBlocks(html);
  const meta: PropertyStructuredMeta = {};

  const product = nodes.find((n) => {
    const t = jsonLdType(n);
    return t === "Product" || t === "RealEstateListing" || t === "Apartment" || t === "House";
  });

  if (product) {
    if (typeof product.sku === "string" && product.sku.trim()) {
      meta.sku = product.sku.trim();
    }
    const offers = product.offers;
    if (typeof offers === "object" && offers !== null && !Array.isArray(offers)) {
      const offer = offers as JsonLdNode;
      const currency =
        typeof offer.priceCurrency === "string" ? offer.priceCurrency.toUpperCase() : "";
      const price = parseUsdPrice(offer.price);
      if (price !== undefined && (currency === "USD" || currency === "")) {
        meta.precio_usd = price;
      }
    }
  }

  const barrio = barrioFromBreadcrumb(nodes);
  if (barrio) meta.barrio = barrio;

  return meta;
}

function extractPropertyMetaFromText(text: string): PropertyStructuredMeta {
  const meta: PropertyStructuredMeta = {};

  const dorm =
    text.match(/\b(\d+)\s*Dorms?\b/i) ??
    text.match(/\b(\d+)\s*dormitorio/i);
  if (dorm) {
    const n = Number.parseInt(dorm[1], 10);
    if (Number.isFinite(n)) meta.dormitorios = n;
  }

  const banos =
    text.match(/\b(\d+)\s*Baños?\b/i) ??
    text.match(/\b(\d+)\s*baño/i);
  if (banos) {
    const n = Number.parseInt(banos[1], 10);
    if (Number.isFinite(n)) meta.banos = n;
  }

  const m2 =
    text.match(/M[²2]\s*totales?\s*:\s*(\d+[.,]?\d*)/i) ??
    text.match(/\b(\d+[.,]?\d*)\s*m[²2]\b/i);
  if (m2) {
    const n = Number.parseFloat(m2[1].replace(",", "."));
    if (Number.isFinite(n) && n > 0) meta.m2 = n;
  }

  if (meta.precio_usd === undefined) {
    const price =
      text.match(/USD\s*([\d.]+)/i) ?? text.match(/U\$S\s*([\d.]+)/i);
    if (price) {
      const n = Number.parseFloat(price[1].replace(/\./g, "").replace(",", "."));
      // PROP formats thousands with dots: 119.900 → need strip dots as thousands
      const asThousands = Number.parseFloat(price[1].replace(/\./g, ""));
      if (Number.isFinite(asThousands) && asThousands >= 1000) {
        meta.precio_usd = asThousands;
      } else if (Number.isFinite(n) && n > 0) {
        meta.precio_usd = n;
      }
    }
  }

  return meta;
}

function isPropFichaPath(pathname: string): boolean {
  return /\/propiedades\/venta-/i.test(pathname);
}

function mergePropertyMeta(
  fromLd: PropertyStructuredMeta,
  fromText: PropertyStructuredMeta,
  url: string,
): PropertyStructuredMeta {
  const meta: PropertyStructuredMeta = {
    ...fromText,
    ...Object.fromEntries(
      Object.entries(fromLd).filter(([, v]) => v !== undefined && v !== ""),
    ),
  };

  if (!meta.tipo_operacion) {
    if (/\/propiedades\/venta-/i.test(url) || /comprar/i.test(url)) {
      meta.tipo_operacion = "venta";
    } else if (/\/propiedades\/alquiler-/i.test(url) || /alquilar/i.test(url)) {
      meta.tipo_operacion = "alquiler";
    }
  }

  // Prefer JSON-LD price/sku/barrio when present
  if (fromLd.precio_usd !== undefined) meta.precio_usd = fromLd.precio_usd;
  if (fromLd.sku) meta.sku = fromLd.sku;
  if (fromLd.barrio) meta.barrio = fromLd.barrio;

  return meta;
}

function extractPropertyStructuredMeta(
  html: string,
  text: string,
  url: string,
): PropertyStructuredMeta | undefined {
  try {
    if (!isPropFichaPath(new URL(url).pathname)) return undefined;
  } catch {
    return undefined;
  }
  return mergePropertyMeta(
    extractPropertyMetaFromJsonLd(html),
    extractPropertyMetaFromText(text),
    url,
  );
}

function countSentences(text: string): number {
  const matches = text.match(/[.!?¡¿](?:\s|$)/g);
  return matches?.length ?? 0;
}

function needsPlaywrightFallback(
  html: string,
  extracted: { text: string; spaRootChars: number },
): { needed: boolean; reason: string } {
  const { text, spaRootChars } = extracted;

  if (text.length < MIN_USEFUL_CHARS) {
    return {
      needed: true,
      reason: `useful text too short (${text.length} < ${MIN_USEFUL_CHARS})`,
    };
  }

  const hasSpaShell =
    /id=["'](__next|root|app|__nuxt)["']/i.test(html) ||
    /data-reactroot|ng-version|data-v-/i.test(html);

  if (hasSpaShell && spaRootChars < MIN_USEFUL_CHARS) {
    return {
      needed: true,
      reason: `empty SPA shell (spa root chars=${spaRootChars})`,
    };
  }

  const jsRequired =
    /enable javascript|habilitar javascript|please enable js|requires? javascript|loading\.\.\./i.test(
      text,
    );
  if (jsRequired && text.length < SHORT_PAGE_CHARS) {
    return {
      needed: true,
      reason: "JS-required message with little content",
    };
  }

  const sentences = countSentences(text);
  if (text.length < SHORT_PAGE_CHARS && sentences < MIN_SENTENCE_COUNT) {
    return {
      needed: true,
      reason: `boilerplate-like content (${sentences} sentences, ${text.length} chars)`,
    };
  }

  return { needed: false, reason: "" };
}

// ---------------------------------------------------------------------------
// Fetch: Cheerio path + Playwright fallback
// ---------------------------------------------------------------------------

interface StaticFetchResult {
  ok: boolean;
  html: string;
  finalUrl: string;
  status?: number;
  error?: string;
  /** True when server returned 4xx/5xx — never retry with Playwright */
  httpError?: boolean;
}

async function fetchHtmlStatic(url: string): Promise<StaticFetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        html: "",
        finalUrl: res.url,
        status: res.status,
        error: `HTTP ${res.status}`,
        httpError: true,
      };
    }
    const contentType = res.headers.get("content-type") ?? "";
    const html = await res.text();
    // Allow XML for sitemaps; HTML for pages
    const isHtml =
      contentType.includes("text/html") ||
      contentType.includes("application/xhtml");
    const isXml =
      contentType.includes("xml") ||
      html.trimStart().startsWith("<?xml") ||
      html.trimStart().startsWith("<urlset") ||
      html.trimStart().startsWith("<sitemapindex");
    if (!isHtml && !isXml) {
      return {
        ok: false,
        html: "",
        finalUrl: res.url,
        status: res.status,
        error: `non-HTML content-type: ${contentType}`,
      };
    }
    return { ok: true, html, finalUrl: res.url, status: res.status };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, html: "", finalUrl: url, error: message };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHtmlPlaywright(
  browser: Browser,
  url: string,
): Promise<StaticFetchResult> {
  const page = await browser.newPage({ userAgent: USER_AGENT });
  try {
    const response = await page.goto(url, {
      waitUntil: "networkidle",
      timeout: FETCH_TIMEOUT_MS,
    });
    if (!response) {
      return { ok: false, html: "", finalUrl: url, error: "no response" };
    }
    const status = response.status();
    if (status >= 400) {
      return {
        ok: false,
        html: "",
        finalUrl: page.url(),
        status,
        error: `HTTP ${status}`,
        httpError: true,
      };
    }
    await new Promise((r) => setTimeout(r, 500));
    const html = await page.content();
    return { ok: true, html, finalUrl: page.url(), status };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, html: "", finalUrl: url, error: message };
  } finally {
    await page.close();
  }
}

interface PageContent {
  url: string;
  title: string;
  text: string;
  method: "cheerio" | "playwright";
  propertyMeta?: PropertyStructuredMeta;
}

function withPropertyMeta(
  page: Omit<PageContent, "propertyMeta">,
  html: string,
): PageContent {
  const propertyMeta = extractPropertyStructuredMeta(html, page.text, page.url);
  return propertyMeta ? { ...page, propertyMeta } : page;
}

async function extractPage(
  url: string,
  domain: string,
  browserRef: { current: Browser | null },
): Promise<PageContent | null> {
  const staticResult = await fetchHtmlStatic(url);

  if (!staticResult.ok) {
    if (staticResult.httpError) {
      console.log(`  ✗ skipped (${staticResult.status ?? "HTTP error"})`);
      return null;
    }
    // Network / timeout only — try Playwright
    console.log(`  ⚠ static fetch failed (${staticResult.error}) → Playwright`);
    const browser = await ensureBrowser(browserRef);
    const pw = await fetchHtmlPlaywright(browser, url);
    if (!pw.ok) {
      if (pw.httpError) {
        console.log(`  ✗ skipped (${pw.status ?? "HTTP error"})`);
      } else {
        console.log(`  ✗ Playwright also failed: ${pw.error}`);
      }
      return null;
    }
    const extracted = extractCleanText(pw.html);
    if (extracted.text.length < 50) {
      console.log(`  ✗ still no useful text after Playwright`);
      return null;
    }
    return withPropertyMeta(
      {
        url: canonicalFromHtml(pw.html, pw.finalUrl, domain),
        title: extracted.title,
        text: extracted.text,
        method: "playwright",
      },
      pw.html,
    );
  }

  const extracted = extractCleanText(staticResult.html);
  const decision = needsPlaywrightFallback(staticResult.html, extracted);
  const canonUrl = canonicalFromHtml(
    staticResult.html,
    staticResult.finalUrl,
    domain,
  );

  if (!decision.needed) {
    return withPropertyMeta(
      {
        url: canonUrl,
        title: extracted.title,
        text: extracted.text,
        method: "cheerio",
      },
      staticResult.html,
    );
  }

  console.log(`  ↪ Playwright fallback: ${decision.reason}`);
  const browser = await ensureBrowser(browserRef);
  const pw = await fetchHtmlPlaywright(browser, url);
  if (!pw.ok) {
    if (pw.httpError) {
      console.log(`  ✗ skipped (${pw.status ?? "HTTP error"})`);
      return null;
    }
    console.log(`  ⚠ Playwright failed (${pw.error}), keeping Cheerio text`);
    if (extracted.text.length < 50) return null;
    return withPropertyMeta(
      {
        url: canonUrl,
        title: extracted.title,
        text: extracted.text,
        method: "cheerio",
      },
      staticResult.html,
    );
  }

  const pwExtracted = extractCleanText(pw.html);
  const pwCanon = canonicalFromHtml(pw.html, pw.finalUrl, domain);
  if (
    pwExtracted.text.length > extracted.text.length * 1.2 ||
    extracted.text.length < MIN_USEFUL_CHARS
  ) {
    return withPropertyMeta(
      {
        url: pwCanon,
        title: pwExtracted.title || extracted.title,
        text: pwExtracted.text,
        method: "playwright",
      },
      pw.html,
    );
  }

  return withPropertyMeta(
    {
      url: canonUrl,
      title: extracted.title,
      text: extracted.text,
      method: "cheerio",
    },
    staticResult.html,
  );
}

async function ensureBrowser(ref: {
  current: Browser | null;
}): Promise<Browser> {
  if (!ref.current) {
    console.log("  🌐 launching local Chromium…");
    ref.current = await chromium.launch({ headless: true });
  }
  return ref.current;
}

// ---------------------------------------------------------------------------
// Sitemap-first discovery
// ---------------------------------------------------------------------------

function parseSitemapLocs(xml: string): string[] {
  const locs: string[] = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) locs.push(m[1].trim());
  return locs;
}

function isSitemapIndex(xml: string): boolean {
  return /<sitemapindex[\s>]/i.test(xml);
}

function sitemapRelevanceScore(sitemapUrl: string, childUrls: string[]): number {
  let score = 0;
  for (const hint of RELEVANT_SITEMAP_HINTS) {
    if (hint.test(sitemapUrl)) score += 50;
  }
  const relevantChildren = childUrls.filter((u) => {
    try {
      const path = new URL(u).pathname;
      return scorePath(path) !== null && (scorePath(path) ?? 0) >= 80;
    } catch {
      return false;
    }
  });
  score += Math.min(relevantChildren.length, 200);
  // Prefer larger catalogs
  score += Math.min(childUrls.length, 100);
  return score;
}

async function discoverFromSitemap(
  domain: string,
): Promise<{ urls: string[]; source: string } | null> {
  const candidates = [
    `${originOf(domain)}/wp-sitemap.xml`,
    `${originOf(domain)}/sitemap.xml`,
    `https://www.${domain}/wp-sitemap.xml`,
    `https://www.${domain}/sitemap.xml`,
  ];

  let indexXml = "";
  let indexUrl = "";
  for (const url of candidates) {
    const res = await fetchHtmlStatic(url);
    if (res.ok && res.html.length > 0) {
      indexXml = res.html;
      indexUrl = res.finalUrl;
      break;
    }
  }
  if (!indexXml) {
    console.log("  (no sitemap found at /wp-sitemap.xml or /sitemap.xml)");
    return null;
  }

  console.log(`  sitemap index: ${indexUrl}`);

  let pageUrls: string[] = [];

  if (isSitemapIndex(indexXml)) {
    const childSitemaps = parseSitemapLocs(indexXml);
    console.log(`  child sitemaps: ${childSitemaps.length}`);

    const fetched = await mapInBatches(
      childSitemaps,
      FETCH_CONCURRENCY,
      FETCH_BATCH_DELAY_MS,
      async (childUrl) => {
        const res = await fetchHtmlStatic(childUrl);
        if (!res.ok) return { childUrl, urls: [] as string[] };
        return { childUrl, urls: parseSitemapLocs(res.html) };
      },
    );

    // Pick the most relevant CPT/catalog sitemap(s)
    const ranked = fetched
      .map((f) => ({
        ...f,
        score: sitemapRelevanceScore(f.childUrl, f.urls),
      }))
      .sort((a, b) => b.score - a.score);

    for (const r of ranked.slice(0, 5)) {
      console.log(
        `    · ${r.childUrl} → ${r.urls.length} urls (score=${r.score})`,
      );
    }

    const best = ranked[0];
    if (!best || best.score < 40 || best.urls.length === 0) {
      console.log("  (sitemap present but no relevant CPT catalog found)");
      // Fall back: take all page URLs from all sitemaps that pass avoid filters
      for (const f of fetched) pageUrls.push(...f.urls);
    } else {
      // Primary: best catalog sitemap
      pageUrls.push(...best.urls);
      // Also pull page-level institutional URLs if a pages sitemap exists
      const pagesSitemap = ranked.find((r) =>
        /posts-page|page-sitemap|pages/i.test(r.childUrl),
      );
      if (pagesSitemap && pagesSitemap.childUrl !== best.childUrl) {
        pageUrls.push(...pagesSitemap.urls);
      }
    }
  } else {
    pageUrls = parseSitemapLocs(indexXml);
  }

  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const raw of pageUrls) {
    const canon = canonicalizeUrl(raw, domain);
    if (!canon) continue;
    const path = new URL(canon).pathname;
    if (scorePath(path) === null) continue;
    if (seen.has(canon)) continue;
    seen.add(canon);
    normalized.push(canon);
  }

  if (normalized.length === 0) return null;

  console.log(`  sitemap yielded ${normalized.length} relevant URLs`);
  return { urls: normalized, source: indexUrl };
}

function collectLinks(
  html: string,
  baseUrl: string,
  domain: string,
): Array<{ url: string; score: number }> {
  const $ = cheerio.load(html);
  const found = new Map<string, number>();

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;
    if (
      href.startsWith("#") ||
      href.startsWith("mailto:") ||
      href.startsWith("tel:") ||
      href.startsWith("javascript:")
    ) {
      return;
    }

    let absolute: URL;
    try {
      absolute = new URL(href, baseUrl);
    } catch {
      return;
    }

    const canon = canonicalizeUrl(absolute.toString(), domain);
    if (!canon) return;

    const score = scorePath(new URL(canon).pathname);
    if (score === null) return;

    const prev = found.get(canon);
    if (prev === undefined || score > prev) found.set(canon, score);
  });

  return [...found.entries()]
    .map(([url, score]) => ({ url, score }))
    .sort((a, b) => b.score - a.score);
}

async function discoverFromSeeds(
  domain: string,
  seeds: string[],
  maxPages: number,
  browserRef: { current: Browser | null },
): Promise<string[]> {
  console.log(`\n🔍 Seed discovery (max=${maxPages}, seeds=${seeds.length})`);

  const fichaUrls = new Set<string>();
  const bySeedLabel = new Map<string, number>();

  const extractFichaLinks = (html: string, baseUrl: string): string[] => {
    const $ = cheerio.load(html);
    const found: string[] = [];
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      if (!href) return;
      let absolute: URL;
      try {
        absolute = new URL(href, baseUrl);
      } catch {
        return;
      }
      const canon = canonicalizeUrl(absolute.toString(), domain);
      if (!canon) return;
      if (!isPropFichaPath(new URL(canon).pathname)) return;
      // Strip query from fichas — listing ?page= must not leak onto detail URLs
      try {
        const u = new URL(canon);
        u.search = "";
        found.push(u.toString().replace(/\/$/, ""));
      } catch {
        found.push(canon);
      }
    });
    return [...new Set(found)];
  };

  const seedLabel = (seedUrl: string): string => {
    try {
      const parts = new URL(seedUrl).pathname.split("/").filter(Boolean);
      // .../comprar/montevideo/cordon/apartamento → cordon
      const barrioIdx = parts.indexOf("montevideo");
      if (barrioIdx >= 0 && parts[barrioIdx + 1]) return parts[barrioIdx + 1];
      return parts[parts.length - 2] ?? seedUrl;
    } catch {
      return seedUrl;
    }
  };

  for (const seedRaw of seeds) {
    const seedCanon = canonicalizeUrl(seedRaw, domain);
    if (!seedCanon) {
      console.log(`  ✗ invalid seed (wrong host?): ${seedRaw}`);
      continue;
    }

    const label = seedLabel(seedCanon);
    let seedNew = 0;
    console.log(`\n  seed [${label}]: ${seedCanon}`);

    for (let page = 1; page <= 50; page++) {
      const pageUrl =
        page === 1
          ? seedCanon.replace(/\?page=\d+$/i, "").replace(/\?$/, "")
          : (() => {
              const u = new URL(seedCanon);
              u.searchParams.set("page", String(page));
              return u.toString();
            })();

      const res = await fetchHtmlStatic(pageUrl);
      if (!res.ok) {
        console.log(`    page ${page}: fetch failed (${res.error ?? res.status}) — stop`);
        break;
      }

      const links = extractFichaLinks(res.html, res.finalUrl || pageUrl);
      let newOnPage = 0;
      for (const link of links) {
        if (!fichaUrls.has(link)) {
          fichaUrls.add(link);
          newOnPage += 1;
          seedNew += 1;
        }
      }
      console.log(
        `    page ${page}: ${links.length} ficha links, ${newOnPage} new (seed total ${seedNew})`,
      );
      if (newOnPage === 0) break;
    }

    bySeedLabel.set(label, (bySeedLabel.get(label) ?? 0) + seedNew);
  }

  console.log(`\n  fichas by seed barrio:`);
  for (const [label, count] of bySeedLabel) {
    console.log(`    · ${label}: ${count}`);
  }
  console.log(`  fichas total: ${fichaUrls.size}`);

  // Institutional: home + contacto + nosotros (if linked)
  const institutional: string[] = [];
  const home = `${originOf(domain)}/`;
  console.log(`\n  fetching home for institutional links: ${home}`);
  const staticHome = await fetchHtmlStatic(home);
  let homeHtml = "";
  let homeFinal = home;
  if (staticHome.ok) {
    homeHtml = staticHome.html;
    homeFinal = staticHome.finalUrl;
  } else if (!staticHome.httpError) {
    const browser = await ensureBrowser(browserRef);
    const pw = await fetchHtmlPlaywright(browser, home);
    if (pw.ok) {
      homeHtml = pw.html;
      homeFinal = pw.finalUrl;
    }
  }

  const homeCanon = canonicalizeUrl(homeFinal, domain) ?? home;
  institutional.push(homeCanon);

  if (homeHtml) {
    const links = collectLinks(homeHtml, homeFinal, domain);
    const instRe =
      /\/(contacto|contact|nosotros|about|quienes|empresa|equipo)\b/i;
    for (const { url } of links) {
      const path = new URL(url).pathname;
      if (instRe.test(path)) institutional.push(url);
    }
  }

  const uniqueInst = [...new Set(institutional)];
  console.log(`  institutional: ${uniqueInst.length}`);
  for (const u of uniqueInst) console.log(`    + ${u}`);

  // Fichas first, then institutional — never include listing hubs
  const ordered = [...fichaUrls].sort((a, b) => a.localeCompare(b));
  const selected = [...ordered, ...uniqueInst].slice(0, maxPages);

  console.log(
    `\n  → selected ${selected.length} / max ${maxPages} (fichas=${ordered.length}, institutional=${uniqueInst.length})`,
  );
  return selected;
}

async function discoverUrls(
  domain: string,
  maxPages: number,
  browserRef: { current: Browser | null },
  seeds: string[] = [],
): Promise<string[]> {
  if (seeds.length > 0) {
    return discoverFromSeeds(domain, seeds, maxPages, browserRef);
  }

  const home = `${originOf(domain)}/`;
  console.log(`\n🔍 Discovering URLs (max=${maxPages})`);

  const scored = new Map<string, number>();

  const add = (url: string, score: number) => {
    const canon = canonicalizeUrl(url, domain);
    if (!canon) return;
    if (scorePath(new URL(canon).pathname) === null) return;
    const prev = scored.get(canon);
    if (prev === undefined || score > prev) scored.set(canon, score);
  };

  // 1) Sitemap-first (generic for all verticals)
  const fromSitemap = await discoverFromSitemap(domain);
  if (fromSitemap) {
    for (const u of fromSitemap.urls) {
      const path = new URL(u).pathname;
      const s = scorePath(path) ?? 20;
      add(u, s);
    }
  }

  // 2) Always supplement with home + hub page-1 institutional links
  console.log(`  fetching home for institutional links: ${home}`);
  const staticHome = await fetchHtmlStatic(home);
  let homeHtml = "";
  let homeFinal = home;
  if (staticHome.ok) {
    homeHtml = staticHome.html;
    homeFinal = staticHome.finalUrl;
  } else if (!staticHome.httpError) {
    const browser = await ensureBrowser(browserRef);
    const pw = await fetchHtmlPlaywright(browser, home);
    if (pw.ok) {
      homeHtml = pw.html;
      homeFinal = pw.finalUrl;
    }
  } else {
    console.log(`  ✗ skipped home (${staticHome.status ?? "HTTP error"})`);
  }

  add(homeFinal, 100);

  if (homeHtml) {
    const links = collectLinks(homeHtml, homeFinal, domain);
    for (const { url, score } of links) {
      // Hub page-1 only — /page/N already excluded by AVOID_PATTERNS
      add(url, score);
    }
  }

  const ranked = [...scored.entries()]
    .map(([url, score]) => ({ url, score }))
    .sort((a, b) => b.score - a.score || a.url.localeCompare(b.url));

  const selected = ranked.slice(0, maxPages);

  const fichaCount = selected.filter((x) =>
    /\/(inmuebles|propiedad|propiedades|habitacion|room|suite)\b/i.test(
      new URL(x.url).pathname,
    ),
  ).length;

  console.log(`\n  ranked candidates: ${ranked.length}`);
  console.log(
    `  → selected ${selected.length} / max ${maxPages} (fichas≈${fichaCount})`,
  );
  for (const { url, score } of selected.slice(0, 12)) {
    console.log(`  + [${score}] ${url}`);
  }
  if (selected.length > 12) {
    console.log(`  … +${selected.length - 12} more`);
  }

  return selected.map((s) => s.url);
}

// ---------------------------------------------------------------------------
// Chunking (~500–800 tokens, overlap ~100 tokens)
// ---------------------------------------------------------------------------

type PageType = "property" | "hub" | "institutional";

interface TextChunk {
  content: string;
  source_url: string;
  metadata: {
    source_url: string;
    title: string;
    chunk_index: number;
    method: "cheerio" | "playwright";
    page_type: PageType;
    precio_usd?: number;
    sku?: string;
    barrio?: string;
    tipo_operacion?: "venta" | "alquiler";
    dormitorios?: number;
    banos?: number;
    m2?: number;
  };
}

function classifyPageType(url: string): PageType {
  try {
    const path = new URL(url).pathname.toLowerCase();
    // PROP (and similar) detail slugs
    if (isPropFichaPath(path) || /\/inmuebles\b/.test(path)) {
      return "property";
    }
    // Listing hubs / category filters — not detail pages
    if (
      /\/propiedades\/(comprar|alquilar)(\/|$)/i.test(path) ||
      /\/(categorias|publicaciones|categoria)\b/.test(path)
    ) {
      return "hub";
    }
    if (
      /\/(propiedad|propiedades|listing|listings|habitacion|habitaciones|room|rooms)\b/.test(
        path,
      )
    ) {
      return "property";
    }
  } catch {
    /* fall through */
  }
  return "institutional";
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

function chunkText(
  text: string,
  sourceUrl: string,
  title: string,
  method: "cheerio" | "playwright",
  pageType: PageType,
  propertyMeta?: PropertyStructuredMeta,
): TextChunk[] {
  const minChars = CHUNK_MIN_TOKENS * CHARS_PER_TOKEN;
  const maxChars = CHUNK_MAX_TOKENS * CHARS_PER_TOKEN;
  const overlapChars = CHUNK_OVERLAP_TOKENS * CHARS_PER_TOKEN;

  if (text.length === 0) return [];

  const paragraphs = text.split(/(?<=[.!?])\s+|\n+/).filter((p) => p.trim());
  const chunks: TextChunk[] = [];
  let buffer = "";

  const baseMeta = (): TextChunk["metadata"] => ({
    source_url: sourceUrl,
    title,
    chunk_index: chunks.length,
    method,
    page_type: pageType,
    ...(propertyMeta ?? {}),
  });

  const flush = () => {
    const content = buffer.trim();
    if (content.length < 40) {
      buffer = "";
      return;
    }
    chunks.push({
      content,
      source_url: sourceUrl,
      metadata: baseMeta(),
    });
  };

  for (const part of paragraphs) {
    const candidate = buffer ? `${buffer} ${part}` : part;
    if (candidate.length <= maxChars) {
      buffer = candidate;
      if (buffer.length >= minChars) {
        flush();
        const prev = chunks[chunks.length - 1]?.content ?? "";
        buffer = prev.slice(-overlapChars).trim();
      }
      continue;
    }

    if (buffer.length >= minChars * 0.6) flush();
    buffer = "";

    for (let i = 0; i < part.length; i += maxChars - overlapChars) {
      const slice = part.slice(i, i + maxChars).trim();
      if (slice.length < 40) continue;
      chunks.push({
        content: slice,
        source_url: sourceUrl,
        metadata: baseMeta(),
      });
    }
  }

  if (buffer.trim().length >= 40) flush();

  if (chunks.length >= 2) {
    const last = chunks[chunks.length - 1];
    if (estimateTokens(last.content) < CHUNK_MIN_TOKENS / 2) {
      const prev = chunks[chunks.length - 2];
      if (
        estimateTokens(prev.content + " " + last.content) <=
        CHUNK_MAX_TOKENS + 50
      ) {
        prev.content = `${prev.content} ${last.content}`;
        chunks.pop();
      }
    }
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// Embeddings + Supabase
// ---------------------------------------------------------------------------

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing env var: ${name}`);
    process.exit(1);
  }
  return v;
}

async function ensureSite(
  supabase: SupabaseClient,
  args: CliArgs,
): Promise<{ tenantId: string; siteId: string }> {
  if (args.siteId) {
    const { data: site, error } = await supabase
      .from("sites")
      .select("id, tenant_id, url")
      .eq("id", args.siteId)
      .single();
    if (error || !site) {
      throw new Error(`site-id not found: ${args.siteId} (${error?.message})`);
    }
    return { tenantId: site.tenant_id as string, siteId: site.id as string };
  }

  const siteUrl = originOf(args.domain);
  const siteUrlWww = `https://www.${args.domain}`;

  const { data: existing } = await supabase
    .from("sites")
    .select("id, tenant_id, url")
    .in("url", [siteUrl, siteUrlWww, `${siteUrl}/`, `${siteUrlWww}/`])
    .limit(1)
    .maybeSingle();

  if (existing) {
    console.log(`Using existing site ${existing.id}`);
    await supabase
      .from("sites")
      .update({ crawl_status: "crawling", url: siteUrl })
      .eq("id", existing.id);
    return {
      tenantId: existing.tenant_id as string,
      siteId: existing.id as string,
    };
  }

  const { data: tenant, error: tenantErr } = await supabase
    .from("tenants")
    .insert({ name: args.tenantName?.trim() || args.domain, plan: "free" })
    .select("id")
    .single();
  if (tenantErr || !tenant) {
    throw new Error(`Failed to create tenant: ${tenantErr?.message}`);
  }

  const { data: site, error: siteErr } = await supabase
    .from("sites")
    .insert({
      tenant_id: tenant.id,
      url: siteUrl,
      vertical: args.vertical,
      crawl_status: "crawling",
      has_structured_metadata: false,
    })
    .select("id")
    .single();
  if (siteErr || !site) {
    throw new Error(`Failed to create site: ${siteErr?.message}`);
  }

  console.log(
    `Created tenant=${tenant.id} (${args.tenantName?.trim() || args.domain}) site=${site.id}`,
  );
  return { tenantId: tenant.id as string, siteId: site.id as string };
}

async function embedChunks(
  openai: OpenAI,
  texts: string[],
): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
    const res = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: batch,
    });
    const sorted = [...res.data].sort((a, b) => a.index - b.index);
    for (const row of sorted) vectors.push(row.embedding);
    console.log(
      `  embeddings ${Math.min(i + batch.length, texts.length)}/${texts.length}`,
    );
  }
  return vectors;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const started = Date.now();
  const args = parseArgs(process.argv.slice(2));

  const supabaseUrl = requireEnv("SUPABASE_URL");
  const supabaseKey = requireEnv("SUPABASE_SERVICE_KEY");
  const openaiKey = requireEnv("OPENAI_API_KEY");

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const openai = new OpenAI({ apiKey: openaiKey });

  console.log(`\n🚀 Ingest start`);
  console.log(`   domain    = ${args.domain}`);
  console.log(`   vertical  = ${args.vertical}`);
  console.log(`   max-pages = ${args.maxPages}`);
  if (args.tenantName) console.log(`   tenant    = ${args.tenantName}`);
  if (args.seeds.length > 0) {
    console.log(`   seeds     = ${args.seeds.length}`);
    for (const s of args.seeds) console.log(`             · ${s}`);
  }

  const { siteId } = await ensureSite(supabase, args);
  const browserRef: { current: Browser | null } = { current: null };

  try {
    const urls = await discoverUrls(
      args.domain,
      args.maxPages,
      browserRef,
      args.seeds,
    );

    console.log(
      `\n📄 Extracting content (${urls.length} pages, concurrency=${FETCH_CONCURRENCY})`,
    );

    const pageResults = await mapInBatches(
      urls,
      FETCH_CONCURRENCY,
      FETCH_BATCH_DELAY_MS,
      async (url, i) => {
        console.log(`\n[${i + 1}/${urls.length}] ${url}`);
        const page = await extractPage(url, args.domain, browserRef);
        if (!page) return null;
        const metaBits = page.propertyMeta
          ? ` · sku=${page.propertyMeta.sku ?? "?"} · USD=${page.propertyMeta.precio_usd ?? "?"} · barrio=${page.propertyMeta.barrio ?? "?"}`
          : "";
        console.log(
          `  ✓ ${page.method} · ${page.text.length} chars · "${page.title.slice(0, 60)}"${metaBits}`,
        );
        return page;
      },
    );

    const pages = pageResults.filter((p): p is PageContent => p !== null);

    // Dedupe by canonical URL in case redirects collapsed some
    const byUrl = new Map<string, PageContent>();
    for (const p of pages) {
      const key = canonicalizeUrl(p.url, args.domain) ?? p.url;
      if (!byUrl.has(key)) byUrl.set(key, { ...p, url: key });
    }
    const uniquePages = [...byUrl.values()];

    const allChunks: TextChunk[] = [];
    const pageTypeCounts: Record<PageType, number> = {
      property: 0,
      hub: 0,
      institutional: 0,
    };
    let metaPopulated = 0;
    for (const page of uniquePages) {
      const pageType = classifyPageType(page.url);
      pageTypeCounts[pageType] += 1;
      if (
        page.propertyMeta?.precio_usd !== undefined &&
        page.propertyMeta.sku &&
        page.propertyMeta.barrio
      ) {
        metaPopulated += 1;
      }
      const parts = chunkText(
        page.text,
        page.url,
        page.title,
        page.method,
        pageType,
        pageType === "property" ? page.propertyMeta : undefined,
      );
      allChunks.push(...parts);
    }

    const propertyPages = uniquePages.filter(
      (p) => classifyPageType(p.url) === "property",
    );

    console.log(
      `\n✂️  Chunked ${uniquePages.length} pages → ${allChunks.length} chunks`,
    );
    console.log(
      `   page_types: property=${pageTypeCounts.property} hub=${pageTypeCounts.hub} institutional=${pageTypeCounts.institutional}`,
    );
    console.log(
      `   property pages with precio+sku+barrio: ${metaPopulated}/${propertyPages.length}`,
    );

    if (allChunks.length === 0) {
      await supabase
        .from("sites")
        .update({
          crawl_status: "failed",
          last_crawled_at: new Date().toISOString(),
        })
        .eq("id", siteId);
      throw new Error("No chunks produced — nothing to embed");
    }

    const { error: delErr } = await supabase
      .from("chunks")
      .delete()
      .eq("site_id", siteId);
    if (delErr) {
      throw new Error(`Failed deleting old chunks: ${delErr.message}`);
    }

    console.log(`\n🧠 Embedding with ${EMBEDDING_MODEL}`);
    const vectors = await embedChunks(
      openai,
      allChunks.map((c) => c.content),
    );

    const rows = allChunks.map((chunk, i) => ({
      site_id: siteId,
      content: chunk.content,
      embedding: vectors[i],
      source_url: chunk.source_url,
      metadata: chunk.metadata,
    }));

    console.log(`\n💾 Inserting ${rows.length} chunks into Supabase`);
    const INSERT_BATCH = 50;
    for (let i = 0; i < rows.length; i += INSERT_BATCH) {
      const batch = rows.slice(i, i + INSERT_BATCH);
      const { error } = await supabase.from("chunks").insert(batch);
      if (error) throw new Error(`Insert failed: ${error.message}`);
      console.log(
        `  inserted ${Math.min(i + batch.length, rows.length)}/${rows.length}`,
      );
    }

    await supabase
      .from("sites")
      .update({
        crawl_status: "completed",
        last_crawled_at: new Date().toISOString(),
        has_structured_metadata: metaPopulated > 0,
      })
      .eq("id", siteId);

    const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
    const cheerioCount = uniquePages.filter((p) => p.method === "cheerio").length;
    const pwCount = uniquePages.filter((p) => p.method === "playwright").length;
    const skipped = urls.length - pages.length;

    console.log(`\n✅ Done`);
    console.log(
      `   pages    = ${uniquePages.length} (cheerio=${cheerioCount}, playwright=${pwCount}, skipped=${skipped})`,
    );
    console.log(`   properties= ${propertyPages.length}`);
    console.log(`   chunks   = ${allChunks.length}`);
    console.log(`   site_id  = ${siteId}`);
    console.log(`   elapsed  = ${elapsedSec}s`);
  } catch (err) {
    await supabase
      .from("sites")
      .update({ crawl_status: "failed" })
      .eq("id", siteId);
    throw err;
  } finally {
    if (browserRef.current) await browserRef.current.close();
  }
}

main().catch((err) => {
  console.error("\n❌ Ingest failed:", err);
  process.exit(1);
});
