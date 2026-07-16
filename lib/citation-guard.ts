/**
 * Slot title disambiguation + post-generation citation price checks.
 */

const TITLE_SIMILARITY_THRESHOLD = 0.9;

export function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Levenshtein similarity in [0, 1] on normalized titles */
export function titleSimilarity(a: string, b: string): number {
  const na = normalizeTitleKey(a);
  const nb = normalizeTitleKey(b);
  if (na === nb) return 1;
  if (!na.length || !nb.length) return 0;
  const dist = levenshtein(na, nb);
  return 1 - dist / Math.max(na.length, nb.length);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

export function extractPropertyId(
  content: string,
  sourceUrl: string,
): string | undefined {
  const fromContent = content.match(
    /ID\s+de\s+la\s+propiedad\s*:\s*(\d+)/i,
  );
  if (fromContent?.[1]) return fromContent[1];

  const fromUrl = sourceUrl.match(/-(\d{2,})(?:\/)?$/);
  if (fromUrl?.[1]) return fromUrl[1];

  return undefined;
}

/** Broad price extraction for U$S / US$ / U$$ / $NNNN */
export function extractPriceLabels(text: string): string[] {
  const labels: string[] = [];
  const re =
    /(?:US\s*\$|USD|U\$\s*S|U\$\$)\s*\$?\s*([\d]{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?|\d+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    labels.push(m[0].replace(/\s+/g, " ").trim());
  }
  const bare = /(?:desde\s+)?\$\s*([\d]{1,3}(?:[.,]\d{3})+)/gi;
  while ((m = bare.exec(text)) !== null) {
    labels.push(m[0].replace(/\s+/g, " ").trim());
  }
  return labels;
}

export function priceDigits(label: string): string {
  return label.replace(/[^\d]/g, "");
}

export function priceAppearsInText(priceLabel: string, haystack: string): boolean {
  const digits = priceDigits(priceLabel);
  if (digits.length < 4) return false;
  const compact = haystack.replace(/[^\d]/g, "");
  if (compact.includes(digits)) return true;
  const spaced = digits.replace(/(\d)(?=(\d{3})+$)/g, "$1[.,\\s]?");
  return new RegExp(spaced).test(haystack);
}

/** Prefer the listing's own Precio: line over sidebar/related unit prices */
export function extractPrimaryPriceLabel(content: string): string | undefined {
  const precioLine = content.match(
    /Precio:\s*((?:US\s*\$|USD|U\$\s*S|U\$\$)\s*\$?\s*[\d.,]+)/i,
  );
  if (precioLine?.[1]) {
    const digits = priceDigits(precioLine[1]);
    if (digits.length >= 4) {
      const withDots = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return `US$ ${withDots}`;
    }
  }
  return formatPriceLabel(content);
}

export function formatPriceLabel(content: string): string | undefined {
  const labels = extractPriceLabels(content);
  if (labels.length === 0) return undefined;
  const digits = priceDigits(labels[0]);
  if (digits.length < 4) return undefined;
  const withDots = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `US$ ${withDots}`;
}

export function buildDisambiguationSuffix(
  content: string,
  sourceUrl: string,
  price?: string,
): string {
  const priceLabel = price ?? extractPrimaryPriceLabel(content);
  const propId = extractPropertyId(content, sourceUrl);
  const slug = sourceUrl.split("/").filter(Boolean).pop() ?? "";
  const fichaKey = slug.match(/-(\d+)$/)?.[1] ?? slug.slice(-24);

  const parts: string[] = [];
  if (priceLabel) parts.push(priceLabel);
  if (propId && propId !== fichaKey) {
    parts.push(`ID ${propId}`);
  } else if (propId) {
    parts.push(`ID ${propId}`);
  }
  // Always include a unique ficha key from the URL so identical marketing
  // titles never produce identical prompt titles.
  parts.push(`ficha ${fichaKey}`);

  return parts.length ? ` — ${parts.join(" · ")}` : "";
}

export interface SlotForDisambiguation {
  title: string;
  content: string;
  source_url: string;
  price?: string;
}

/**
 * For titles that collide (exact or similarity > 90%), set promptTitle with
 * a price/ID suffix. Non-colliding slots keep promptTitle === title.
 */
export function applyTitleDisambiguation<T extends SlotForDisambiguation>(
  slots: T[],
): Array<T & { promptTitle: string }> {
  const needsSuffix = new Set<number>();
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      if (titleSimilarity(slots[i].title, slots[j].title) > TITLE_SIMILARITY_THRESHOLD) {
        needsSuffix.add(i);
        needsSuffix.add(j);
      }
    }
  }

  return slots.map((slot, i) => {
    if (!needsSuffix.has(i)) {
      return { ...slot, promptTitle: slot.title };
    }
    const suffix = buildDisambiguationSuffix(
      slot.content,
      slot.source_url,
      slot.price,
    );
    return { ...slot, promptTitle: `${slot.title}${suffix}` };
  });
}

/**
 * For each [n] in raw model text, if a price appears in that citation's
 * segment (text since the previous [n], or from start for the first) and
 * that price is NOT in the cited slot content → reject that citation.
 */
export function filterCitationsByPriceMatch(
  rawAssistant: string,
  slots: Array<{ n: number; content: string; source_url: string }>,
  citedIndices: number[],
): { accepted: number[]; rejected: Array<{ n: number; price: string; url: string }> } {
  const slotByN = new Map(slots.map((s) => [s.n, s]));
  const pricesByCite = new Map<number, string[]>();

  const markers: Array<{ n: number; index: number; end: number }> = [];
  const markerRe = /\[(\d+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(rawAssistant)) !== null) {
    markers.push({
      n: Number.parseInt(m[1], 10),
      index: m.index,
      end: m.index + m[0].length,
    });
  }

  for (let i = 0; i < markers.length; i++) {
    const { n, index } = markers[i];
    const prevEnd = i === 0 ? 0 : markers[i - 1].end;
    const window = rawAssistant.slice(prevEnd, index);
    const prices = extractPriceLabels(window);
    if (prices.length === 0) continue;
    const prev = pricesByCite.get(n) ?? [];
    pricesByCite.set(n, [...prev, ...prices]);
  }

  const accepted: number[] = [];
  const rejected: Array<{ n: number; price: string; url: string }> = [];

  for (const n of citedIndices) {
    const slot = slotByN.get(n);
    if (!slot) continue;
    const nearPrices = pricesByCite.get(n) ?? [];
    if (nearPrices.length === 0) {
      accepted.push(n);
      continue;
    }
    const mismatch = nearPrices.find((p) => !priceAppearsInText(p, slot.content));
    if (mismatch) {
      rejected.push({ n, price: mismatch, url: slot.source_url });
    } else {
      accepted.push(n);
    }
  }

  return { accepted, rejected };
}
