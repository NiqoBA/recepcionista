export type Currency = "USD" | "UYU";

export interface QueryFilters {
  operacion?: "venta" | "alquiler";
  zona?: string;
  dormitorios?: number;
  precioMin?: number;
  precioMax?: number;
  currency?: Currency;
  /** True when at least one filter that should drive post-filtering is present */
  hasHardFilters: boolean;
  /** Price filter is only hard when currency was explicit in the message */
  priceStrict: boolean;
}

const ZONAS_UY = [
  "solymar",
  "lagomar",
  "carrasco",
  "barra de carrasco",
  "buceo",
  "punta ballena",
  "pinamar",
  "ciudad de la costa",
  "shangrila",
  "el pinar",
  "san jose de carrasco",
  "lomas de solymar",
  "atlantida",
  "maldonado",
  "pocitos",
  "cordon",
  "cordón",
  "malvin",
  "centro",
  "parque batlle",
];

function stripAccents(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "");
}

function parseNumberLoose(raw: string): number {
  const cleaned = raw.replace(/\./g, "").replace(/,/g, ".");
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function detectCurrency(message: string, nearIndex: number): Currency | undefined {
  const window = message.slice(Math.max(0, nearIndex - 24), nearIndex + 40);
  if (/us\s*\$|usd|d[oó]lares?/i.test(window)) return "USD";
  if (/\buyu\b|pesos?/i.test(window)) return "UYU";
  // Bare $ alone is ambiguous in UY — do not treat as strict currency
  return undefined;
}

export function parseQueryFilters(message: string): QueryFilters {
  const text = message.toLowerCase();
  const textNorm = stripAccents(text);

  let operacion: QueryFilters["operacion"];
  if (/\b(alquil(ar|er)|renta|rentar)\b/i.test(text)) operacion = "alquiler";
  else if (/\b(compr(ar|a)|venta|vender)\b/i.test(text)) operacion = "venta";

  let dormitorios: number | undefined;
  const dormMatch = text.match(
    /(\d+)\s*(?:dorm(?:itorios?)?|hab(?:itaciones?)?|amb(?:ientes?)?)\b/i,
  );
  if (dormMatch) {
    const n = Number.parseInt(dormMatch[1], 10);
    if (n >= 0 && n <= 20) dormitorios = n;
  }

  let zona: string | undefined;
  const sortedZonas = [...ZONAS_UY].sort((a, b) => b.length - a.length);
  for (const z of sortedZonas) {
    const zNorm = stripAccents(z.toLowerCase());
    if (textNorm.includes(zNorm) || text.includes(z)) {
      // Canonical unaccented form for SQL ILIKE / translate matching
      zona = zNorm;
      break;
    }
  }

  let precioMin: number | undefined;
  let precioMax: number | undefined;
  let currency: Currency | undefined;
  let priceStrict = false;

  const hasta = text.match(
    /hasta\s*(?:us\s*\$|usd|uyu|\$|d[oó]lares?|pesos?)?\s*([\d.,]+)\s*(mil)?/i,
  );
  if (hasta && hasta.index !== undefined) {
    let n = parseNumberLoose(hasta[1]);
    if (hasta[2] && n < 10000) n *= 1000;
    if (Number.isFinite(n)) {
      precioMax = n;
      currency = detectCurrency(text, hasta.index) ?? (hasta[2] ? "USD" : undefined);
      priceStrict = currency !== undefined;
    }
  }

  const menosDe = text.match(
    /menos\s+de\s*(?:us\s*\$|usd|uyu|\$|d[oó]lares?|pesos?)?\s*([\d.,]+)\s*(mil)?/i,
  );
  if (menosDe && menosDe.index !== undefined && precioMax === undefined) {
    let n = parseNumberLoose(menosDe[1]);
    if (menosDe[2] && n < 10000) n *= 1000;
    if (Number.isFinite(n)) {
      precioMax = n;
      currency =
        detectCurrency(text, menosDe.index) ?? (menosDe[2] ? "USD" : undefined);
      priceStrict = currency !== undefined;
    }
  }

  const desde = text.match(
    /desde\s*(?:us\s*\$|usd|uyu|\$|d[oó]lares?|pesos?)?\s*([\d.,]+)\s*(mil)?/i,
  );
  if (desde && desde.index !== undefined) {
    let n = parseNumberLoose(desde[1]);
    if (desde[2] && n < 10000) n *= 1000;
    if (Number.isFinite(n)) {
      precioMin = n;
      if (!currency) {
        currency =
          detectCurrency(text, desde.index) ?? (desde[2] ? "USD" : undefined);
      }
      priceStrict = currency !== undefined;
    }
  }

  // "US$ 150000" / "150 mil dólares" without desde/hasta → soft budget hint only if currency explicit
  if (precioMin === undefined && precioMax === undefined) {
    const bare = text.match(
      /(?:us\s*\$|usd)\s*([\d.,]+)|([\d.,]+)\s*(?:mil\s+)?d[oó]lares?/i,
    );
    if (bare && bare.index !== undefined) {
      const raw = bare[1] ?? bare[2];
      let n = parseNumberLoose(raw);
      if (/mil/i.test(bare[0]) && n < 10000) n *= 1000;
      if (Number.isFinite(n)) {
        precioMax = n;
        currency = "USD";
        priceStrict = true;
      }
    }
  }

  const hasHardFilters = Boolean(
    operacion ||
      zona ||
      dormitorios !== undefined ||
      (priceStrict && (precioMin !== undefined || precioMax !== undefined)),
  );

  return {
    operacion,
    zona,
    dormitorios,
    precioMin,
    precioMax,
    currency,
    hasHardFilters,
    priceStrict,
  };
}

export interface RankedChunk {
  id: string;
  content: string;
  source_url: string;
  metadata: Record<string, unknown>;
  similarity: number;
}

function titleOf(chunk: RankedChunk): string {
  const t = chunk.metadata.title;
  return typeof t === "string" ? t : "";
}

function haystack(chunk: RankedChunk): string {
  return `${titleOf(chunk)}\n${chunk.content}\n${chunk.source_url}`.toLowerCase();
}

function extractPricesUsd(text: string): number[] {
  const prices: number[] = [];
  const re = /(?:us\s*\$|usd)\s*([\d.,]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const n = parseNumberLoose(m[1]);
    if (Number.isFinite(n)) prices.push(n);
  }
  return prices;
}

export function applyHardFilters(
  chunks: RankedChunk[],
  filters: QueryFilters,
): RankedChunk[] {
  if (!filters.hasHardFilters) return chunks;

  return chunks.filter((chunk) => {
    const h = haystack(chunk);

    if (filters.operacion === "alquiler") {
      if (!/(alquiler|alquila|renta|temporada)/i.test(h)) return false;
    }
    if (filters.operacion === "venta") {
      if (!/(venta|vende|compra|pozo)/i.test(h)) return false;
      // Prefer excluding pure rental listings when looking to buy
      if (/\balquiler\b/i.test(h) && !/\bventa\b/i.test(h)) return false;
    }

    if (filters.zona && !stripAccents(h).includes(filters.zona.toLowerCase())) {
      return false;
    }

    if (filters.dormitorios !== undefined) {
      const d = filters.dormitorios;
      const dormOk =
        new RegExp(
          `(?:habitaciones?|dormitorios?|dorm|amb(?:ientes?)?)\\s*[:\\s]*${d}\\b|\\b${d}\\s*(?:dorm|habitacion|amb)`,
          "i",
        ).test(h) ||
        (d === 0 && /monoambiente|studio/i.test(h));
      if (!dormOk) return false;
    }

    if (
      filters.priceStrict &&
      (filters.precioMin !== undefined || filters.precioMax !== undefined)
    ) {
      const prices = extractPricesUsd(h);
      // If we can't find comparable USD prices in the chunk, don't hard-reject
      // when currency was USD; for UYU we skip strict numeric filter (rare in this KB)
      if (filters.currency === "UYU") {
        // Soft: keep chunk; structured UYU prices are uncommon in current corpus
      } else if (prices.length > 0) {
        const ok = prices.some((p) => {
          if (filters.precioMin !== undefined && p < filters.precioMin) return false;
          if (filters.precioMax !== undefined && p > filters.precioMax) return false;
          return true;
        });
        if (!ok) return false;
      }
    }

    return true;
  });
}

/** Params for match_chunks_filtered RPC (null = no constraint). */
export interface StructuredMatchFilters {
  filter_barrio: string | null;
  filter_dormitorios: number | null;
  filter_precio_min: number | null;
  filter_precio_max: number | null;
  filter_operacion: string | null;
}

/**
 * Build SQL filter args from parsed query filters.
 * Price bounds only apply when priceStrict (explicit USD/"mil" budget).
 */
export function toStructuredMatchFilters(
  filters: QueryFilters,
): StructuredMatchFilters {
  const applyPrice =
    filters.priceStrict &&
    filters.currency !== "UYU" &&
    (filters.precioMin !== undefined || filters.precioMax !== undefined);

  return {
    filter_barrio: filters.zona ?? null,
    filter_dormitorios:
      filters.dormitorios !== undefined ? filters.dormitorios : null,
    filter_precio_min:
      applyPrice && filters.precioMin !== undefined ? filters.precioMin : null,
    filter_precio_max:
      applyPrice && filters.precioMax !== undefined ? filters.precioMax : null,
    filter_operacion: filters.operacion ?? null,
  };
}

export function hasActiveStructuredFilters(f: StructuredMatchFilters): boolean {
  return (
    f.filter_barrio !== null ||
    f.filter_dormitorios !== null ||
    f.filter_precio_min !== null ||
    f.filter_precio_max !== null ||
    f.filter_operacion !== null
  );
}

export function extractPriceFromContent(content: string): string | undefined {
  const m = content.match(/(?:US\s*\$|USD)\s*([\d.,]+)/i);
  if (!m) return undefined;
  return `US$ ${m[1]}`;
}
