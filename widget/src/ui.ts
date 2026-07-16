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
}

const CHAT_ICON = `
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>
</svg>
`;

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
  private readonly onSend: (text: string) => void;
  private readonly onClose?: () => void;
  private busy = false;
  /** Live assistant bubble being streamed into (if any). */
  private streamingBody: HTMLElement | null = null;
  private streamingBlock: HTMLElement | null = null;

  constructor(shadow: ShadowRoot, options: WidgetUIOptions) {
    this.onSend = options.onSend;
    this.onClose = options.onClose;

    const style = document.createElement("style");
    style.textContent = WIDGET_CSS;
    shadow.appendChild(style);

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
      </div>
      <button type="button" class="rw-bubble" aria-label="Abrir chat">${CHAT_ICON}</button>
    `;

    const titleEl = this.root.querySelector(".rw-header-title") as HTMLElement;
    titleEl.textContent = options.businessName;

    this.messagesEl = this.root.querySelector(".rw-messages") as HTMLElement;
    this.typingEl = this.root.querySelector(".rw-typing") as HTMLElement;
    this.inputEl = this.root.querySelector(".rw-input") as HTMLTextAreaElement;
    this.sendBtn = this.root.querySelector(".rw-send") as HTMLButtonElement;

    const bubble = this.root.querySelector(".rw-bubble") as HTMLButtonElement;
    const closeBtn = this.root.querySelector(".rw-close") as HTMLButtonElement;
    const form = this.root.querySelector(".rw-composer") as HTMLFormElement;

    bubble.addEventListener("click", () => this.setOpen(true));
    closeBtn.addEventListener("click", () => this.setOpen(false));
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

    shadow.appendChild(this.root);

    this.appendAssistant(
      "Hola, ¿en qué te puedo ayudar? Contame qué estás buscando.",
    );
  }

  setOpen(open: boolean): void {
    this.root.classList.toggle("is-open", open);
    if (open) {
      this.inputEl.focus();
    } else {
      this.onClose?.();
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
    el.textContent = text;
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
    if (this.streamingBlock && cards.length > 0) {
      const wrap = document.createElement("div");
      wrap.className = "rw-cards";
      for (const card of cards) {
        wrap.appendChild(this.buildCard(card));
      }
      this.streamingBlock.appendChild(wrap);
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
