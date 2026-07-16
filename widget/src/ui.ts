import { WIDGET_CSS } from "./styles";

export interface PropertyCard {
  title: string;
  url: string;
  price?: string;
}

export interface WidgetUIOptions {
  businessName: string;
  onSend: (text: string) => void;
  /** Fired when the user closes the panel (e.g. abort in-flight chat). */
  onClose?: () => void;
  /**
   * WhatsApp number for the fixed footer CTA (digits, with country code).
   * If omitted, the WhatsApp button is not rendered.
   */
  whatsappNumber?: string;
  /** Hint bubble text next to the launcher. */
  hintText?: string;
}

const DEFAULT_HINT_TEXT = "¿Buscás alguna propiedad? Preguntame";
const HINT_SHOW_DELAY_MS = 2500;
const HINT_AUTO_HIDE_MS = 7000;

const CHAT_ICON = `
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>
</svg>
`;

const WHATSAPP_ICON = `
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.47-4.435 9.89-9.885 9.89m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>
</svg>
`;

function normalizeWhatsAppDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

/** Lead-capture closing line — always shown in bold in the widget. */
const CONTACT_CTA_RE =
  /Si alguna te interesa,\s*dejame tu nombre y un (?:tel[eé]fono|telefono) o (?:email|e-mail|mail) y un agente te contacta\.?/i;

/**
 * When property cards will render, keep only the intro (up to first ":")
 * plus the contact CTA — drop redundant titles/prices listed in the text.
 */
function splitRecommendationCopy(text: string): { intro: string; cta: string } {
  const trimmed = text.replace(/\s+/g, " ").trim();
  const ctaMatch = trimmed.match(CONTACT_CTA_RE);
  let cta = "";
  let body = trimmed;
  if (ctaMatch && ctaMatch.index !== undefined) {
    cta = ctaMatch[0].trim();
    body = trimmed.slice(0, ctaMatch.index).trim();
  }

  const colon = body.indexOf(":");
  if (colon >= 0) {
    body = body.slice(0, colon + 1).trim();
  }

  return { intro: body, cta };
}

function setAssistantHtml(el: HTMLElement, text: string): void {
  el.textContent = "";
  const ctaMatch = text.match(CONTACT_CTA_RE);
  if (!ctaMatch || ctaMatch.index === undefined) {
    el.textContent = text;
    return;
  }

  const before = text.slice(0, ctaMatch.index).trimEnd();
  const cta = ctaMatch[0].trim();
  const after = text.slice(ctaMatch.index + ctaMatch[0].length);

  if (before.trim()) {
    el.appendChild(document.createTextNode(before.trim()));
    el.appendChild(document.createElement("br"));
  }

  const strong = document.createElement("strong");
  strong.className = "rw-msg-cta";
  strong.textContent = cta;
  el.appendChild(strong);

  if (after.trim()) {
    el.appendChild(document.createTextNode(after));
  }
}

/**
 * Shadow-DOM UI shell: bubble + panel + message stream + property cards.
 * Connection logic (fetch/SSE) lives outside and drives this via public methods.
 */
export class WidgetUI {
  readonly root: HTMLElement;
  private readonly messagesEl: HTMLElement;
  private readonly typingEl: HTMLElement;
  private readonly inputEl: HTMLTextAreaElement;
  private readonly sendBtn: HTMLButtonElement;
  private readonly hintEl: HTMLElement;
  private readonly onSend: (text: string) => void;
  private readonly onClose?: () => void;
  private busy = false;
  /** Live assistant bubble being streamed into (if any). */
  private streamingBody: HTMLElement | null = null;
  private streamingBlock: HTMLElement | null = null;
  /** In-memory for this mount — once chat opens, hint never returns. */
  private chatOpenedOnce = false;
  private hintDismissed = false;
  private hintShowTimer: ReturnType<typeof setTimeout> | null = null;
  private hintHideTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onDocPointerDown: (e: PointerEvent) => void;

  constructor(shadow: ShadowRoot, options: WidgetUIOptions) {
    this.onSend = options.onSend;
    this.onClose = options.onClose;

    const style = document.createElement("style");
    style.textContent = WIDGET_CSS;
    shadow.appendChild(style);

    const waDigits = options.whatsappNumber
      ? normalizeWhatsAppDigits(options.whatsappNumber)
      : null;
    const waFooter = waDigits
      ? `
        <a class="rw-whatsapp"
           href="https://wa.me/${waDigits}"
           target="_blank"
           rel="noopener noreferrer">
          ${WHATSAPP_ICON}
          <span>Escribinos por WhatsApp</span>
        </a>`
      : "";

    const hintText =
      options.hintText?.trim() || DEFAULT_HINT_TEXT;

    this.root = document.createElement("div");
    this.root.className = "rw-root";
    this.root.innerHTML = `
      <div class="rw-panel" role="dialog" aria-label="Chat de asistencia">
        <header class="rw-header">
          <div>
            <p class="rw-header-title"></p>
            <p class="rw-header-sub">Asistente · respondemos al instante</p>
          </div>
          <button type="button" class="rw-close" aria-label="Cerrar">×</button>
        </header>
        <div class="rw-messages" role="log" aria-live="polite"></div>
        <div class="rw-typing" aria-hidden="true">
          <span></span><span></span><span></span>
        </div>
        <form class="rw-composer">
          <textarea class="rw-input" rows="1" placeholder="Escribí tu consulta…" aria-label="Mensaje"></textarea>
          <button type="submit" class="rw-send">Enviar</button>
        </form>
        ${waFooter}
      </div>
      <div class="rw-hint" role="status" aria-live="polite" hidden>
        <span class="rw-hint-text"></span>
        <button type="button" class="rw-hint-close" aria-label="Cerrar sugerencia">×</button>
      </div>
      <button type="button" class="rw-bubble" aria-label="Abrir chat">${CHAT_ICON}</button>
    `;

    const titleEl = this.root.querySelector(".rw-header-title") as HTMLElement;
    titleEl.textContent = options.businessName;

    this.messagesEl = this.root.querySelector(".rw-messages") as HTMLElement;
    this.typingEl = this.root.querySelector(".rw-typing") as HTMLElement;
    this.inputEl = this.root.querySelector(".rw-input") as HTMLTextAreaElement;
    this.sendBtn = this.root.querySelector(".rw-send") as HTMLButtonElement;
    this.hintEl = this.root.querySelector(".rw-hint") as HTMLElement;
    const hintTextEl = this.hintEl.querySelector(".rw-hint-text") as HTMLElement;
    hintTextEl.textContent = hintText;

    const bubble = this.root.querySelector(".rw-bubble") as HTMLButtonElement;
    const closeBtn = this.root.querySelector(".rw-close") as HTMLButtonElement;
    const hintClose = this.root.querySelector(".rw-hint-close") as HTMLButtonElement;
    const form = this.root.querySelector(".rw-composer") as HTMLFormElement;

    bubble.addEventListener("click", () => this.setOpen(true));
    closeBtn.addEventListener("click", () => this.setOpen(false));
    hintClose.addEventListener("click", (e) => {
      e.stopPropagation();
      this.dismissHint(true);
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.submit();
    });
    this.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.submit();
      }
    });

    this.onDocPointerDown = (e: PointerEvent) => {
      if (this.hintDismissed || !this.hintEl.classList.contains("is-visible")) {
        return;
      }
      const path = e.composedPath();
      // Keep hint if interacting with it or the launcher (launcher opens chat → dismisses)
      if (path.includes(this.hintEl) || path.includes(bubble)) return;
      this.dismissHint(true);
    };
    document.addEventListener("pointerdown", this.onDocPointerDown, true);

    shadow.appendChild(this.root);

    this.appendAssistant(
      "Hola, ¿en qué te puedo ayudar? Contame qué estás buscando.",
    );

    this.scheduleHint();
  }

  setOpen(open: boolean): void {
    this.root.classList.toggle("is-open", open);
    if (open) {
      this.chatOpenedOnce = true;
      this.dismissHint(true);
      this.inputEl.focus();
    } else {
      this.onClose?.();
    }
  }

  private scheduleHint(): void {
    if (this.chatOpenedOnce || this.hintDismissed) return;
    this.clearHintTimers();
    this.hintShowTimer = setTimeout(() => {
      this.hintShowTimer = null;
      if (this.chatOpenedOnce || this.hintDismissed) return;
      this.hintEl.hidden = false;
      // Force reflow so transition runs
      void this.hintEl.offsetWidth;
      this.hintEl.classList.add("is-visible");
      this.hintHideTimer = setTimeout(() => {
        this.hintHideTimer = null;
        this.dismissHint(true);
      }, HINT_AUTO_HIDE_MS);
    }, HINT_SHOW_DELAY_MS);
  }

  private dismissHint(permanent: boolean): void {
    if (permanent) this.hintDismissed = true;
    this.clearHintTimers();
    this.hintEl.classList.remove("is-visible");
    window.setTimeout(() => {
      if (!this.hintEl.classList.contains("is-visible")) {
        this.hintEl.hidden = true;
      }
    }, 240);
  }

  private clearHintTimers(): void {
    if (this.hintShowTimer !== null) {
      clearTimeout(this.hintShowTimer);
      this.hintShowTimer = null;
    }
    if (this.hintHideTimer !== null) {
      clearTimeout(this.hintHideTimer);
      this.hintHideTimer = null;
    }
  }

  setBusy(busy: boolean): void {
    this.busy = busy;
    this.sendBtn.disabled = busy;
    this.inputEl.disabled = busy;
    this.typingEl.classList.toggle("is-on", busy && !this.streamingBody);
    this.typingEl.setAttribute("aria-hidden", busy ? "false" : "true");
  }

  appendUser(text: string): void {
    const el = document.createElement("div");
    el.className = "rw-msg rw-msg--user";
    el.textContent = text;
    this.messagesEl.appendChild(el);
    this.scrollToBottom();
  }

  appendAssistant(text: string): HTMLElement {
    const el = document.createElement("div");
    el.className = "rw-msg rw-msg--assistant";
    setAssistantHtml(el, text);
    this.messagesEl.appendChild(el);
    this.scrollToBottom();
    return el;
  }

  appendError(text: string): void {
    const el = document.createElement("div");
    el.className = "rw-msg rw-msg--error";
    el.textContent = text;
    this.messagesEl.appendChild(el);
    this.scrollToBottom();
  }

  /** Start a streaming assistant message (empty bubble + hide typing dots). */
  beginAssistantStream(): void {
    const block = document.createElement("div");
    block.className = "rw-msg-block";
    const body = document.createElement("div");
    body.className = "rw-msg rw-msg--assistant";
    body.textContent = "";
    block.appendChild(body);
    this.messagesEl.appendChild(block);
    this.streamingBlock = block;
    this.streamingBody = body;
    this.typingEl.classList.remove("is-on");
    this.scrollToBottom();
  }

  appendAssistantToken(token: string): void {
    if (!this.streamingBody) this.beginAssistantStream();
    if (!this.streamingBody) return;
    this.streamingBody.textContent =
      (this.streamingBody.textContent ?? "") + token;
    this.scrollToBottom();
  }

  endAssistantStream(cards: PropertyCard[]): void {
    const body = this.streamingBody;
    const block = this.streamingBlock;
    if (body) {
      const raw = body.textContent ?? "";
      if (cards.length > 0) {
        const { intro, cta } = splitRecommendationCopy(raw);
        body.textContent = intro;
        if (block && cards.length > 0) {
          const wrap = document.createElement("div");
          wrap.className = "rw-cards";
          for (const card of cards) {
            wrap.appendChild(this.buildCard(card));
          }
          block.appendChild(wrap);
        }
        if (block && cta) {
          const ctaEl = document.createElement("div");
          ctaEl.className = "rw-msg rw-msg--assistant rw-msg--cta";
          const strong = document.createElement("strong");
          strong.textContent = cta;
          ctaEl.appendChild(strong);
          block.appendChild(ctaEl);
        }
      } else {
        setAssistantHtml(body, raw.trim());
      }
    } else if (block && cards.length > 0) {
      const wrap = document.createElement("div");
      wrap.className = "rw-cards";
      for (const card of cards) {
        wrap.appendChild(this.buildCard(card));
      }
      block.appendChild(wrap);
    }

    this.streamingBody = null;
    this.streamingBlock = null;
    this.scrollToBottom();
  }

  private buildCard(card: PropertyCard): HTMLElement {
    const el = document.createElement("article");
    el.className = "rw-card";
    const title = document.createElement("p");
    title.className = "rw-card-title";
    title.textContent = card.title;
    el.appendChild(title);
    if (card.price) {
      const price = document.createElement("p");
      price.className = "rw-card-price";
      price.textContent = card.price;
      el.appendChild(price);
    }
    const link = document.createElement("a");
    link.className = "rw-card-link";
    link.href = card.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Ver propiedad";
    el.appendChild(link);
    return el;
  }

  private submit(): void {
    if (this.busy) return;
    const text = this.inputEl.value.trim();
    if (!text) return;
    this.inputEl.value = "";
    this.onSend(text);
  }

  private scrollToBottom(): void {
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }
}
