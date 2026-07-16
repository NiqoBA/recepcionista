/**
 * Streaming stripper for citation markers like [1], [12] and markdown links
 * [text](url). Emits clean text to the client; collects numeric citation indices.
 */
export class CitationStripper {
  private buffer = "";
  readonly cited = new Set<number>();

  push(chunk: string): string {
    this.buffer += chunk;
    let out = "";

    while (this.buffer.length > 0) {
      const open = this.buffer.indexOf("[");
      if (open === -1) {
        out += stripBareUrls(this.buffer);
        this.buffer = "";
        break;
      }

      out += stripBareUrls(this.buffer.slice(0, open));
      const rest = this.buffer.slice(open);

      // Incomplete numeric marker at end of buffer — wait for more data
      if (/^\[\d*$/.test(rest)) {
        this.buffer = rest;
        break;
      }

      const numeric = rest.match(/^\[(\d+)\]/);
      if (numeric) {
        this.cited.add(Number.parseInt(numeric[1], 10));
        this.buffer = rest.slice(numeric[0].length);
        continue;
      }

      // Complete markdown link [label](url) — strip entirely (keep no label)
      const mdLink = rest.match(
        /^\[[^\]]+\]\(\s*(?:https?:\/\/|\/)[^)\s]*\s*\)/,
      );
      if (mdLink) {
        this.buffer = rest.slice(mdLink[0].length);
        continue;
      }

      // Incomplete markdown link — wait
      if (
        /^\[[^\]]*$/.test(rest) ||
        /^\[[^\]]+\]\s*$/.test(rest) ||
        /^\[[^\]]+\]\(\s*(?:https?:\/\/|\/)?[^)]*$/.test(rest)
      ) {
        this.buffer = rest;
        break;
      }

      // Not a citation or markdown link — emit '[' and continue
      out += "[";
      this.buffer = rest.slice(1);
    }

    return out;
  }

  flush(): string {
    const rest = stripBareUrls(this.buffer);
    this.buffer = "";
    return rest;
  }
}

/** Final safety net: remove any remaining markdown links / bare URLs */
export function stripMarkdownLinksAndBareUrls(text: string): string {
  return stripBareUrls(
    text.replace(/\[[^\]]+\]\(\s*(?:https?:\/\/|\/)[^)\s]*\s*\)/g, ""),
  )
    .replace(/\s{2,}/g, " ")
    .trim();
}

function stripBareUrls(text: string): string {
  return text.replace(/https?:\/\/[^\s<>\)\]]+/gi, "").replace(/\s{2,}/g, " ");
}

export interface ContactInfo {
  name?: string;
  email?: string;
  phone?: string;
}

export function extractContactInfo(text: string): ContactInfo | null {
  const emailMatch = text.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
  );
  const phoneMatch = text.match(
    /(?:\+?598\s?)?(?:09\d{7}|2\d{7}|\d{3}[\s-]?\d{3}[\s-]?\d{3,4})/,
  );

  if (!emailMatch && !phoneMatch) return null;

  let name: string | undefined;
  const namePatterns = [
    /(?:me llamo|soy|mi nombre es)\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]+(?:\s+[A-Za-zÁÉÍÓÚÑáéíóúñ]+){0,2})/i,
    /^([A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}(?:\s+[A-Za-zÁÉÍÓÚÑáéíóúñ]+){0,2})\s*[,.]?\s*(?:mi\s+)?(?:mail|email|correo|tel|cel|whatsapp)/i,
  ];
  for (const re of namePatterns) {
    const m = text.match(re);
    if (m?.[1]) {
      name = m[1].trim();
      break;
    }
  }

  return {
    name,
    email: emailMatch?.[0],
    phone: phoneMatch?.[0]?.replace(/\s+/g, " ").trim(),
  };
}
