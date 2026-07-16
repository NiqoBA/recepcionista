import { sendChatMessage } from "./api";
import { WidgetSession } from "./session";
import { WidgetUI } from "./ui";

interface BootConfig {
  tenantId: string;
  apiBase: string;
  businessName: string;
  whatsappNumber?: string;
  hintText?: string;
}

function readConfig(script: HTMLScriptElement): BootConfig | null {
  const tenantId = script.getAttribute("data-tenant-id")?.trim();
  if (!tenantId) {
    console.error("[recepcionista] missing data-tenant-id on script tag");
    return null;
  }
  const rawApiBase = script.getAttribute("data-api-base")?.trim() ?? "";
  // Empty / missing → same-origin relative URLs (works on Vercel demos).
  // Explicit absolute URL → cross-origin embed on a real customer site.
  const apiBase = rawApiBase;
  const businessName =
    script.getAttribute("data-business-name")?.trim() || "Asistente";
  const whatsappNumber =
    script.getAttribute("data-whatsapp-number")?.trim() || undefined;
  const hintText =
    script.getAttribute("data-hint-text")?.trim() || undefined;
  return { tenantId, apiBase, businessName, whatsappNumber, hintText };
}

function findScript(): HTMLScriptElement | null {
  if (document.currentScript instanceof HTMLScriptElement) {
    return document.currentScript;
  }
  const scripts = document.querySelectorAll<HTMLScriptElement>(
    "script[data-tenant-id]",
  );
  return scripts.length ? scripts[scripts.length - 1] : null;
}

function boot(): void {
  const script = findScript();
  if (!script) {
    console.error("[recepcionista] script tag not found");
    return;
  }
  const config = readConfig(script);
  if (!config) return;
  const { tenantId, apiBase, businessName, whatsappNumber, hintText } = config;

  const host = document.createElement("div");
  host.id = "recepcionista-widget-root";
  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  const session = new WidgetSession();
  let abort: AbortController | null = null;
  let streaming = false;

  const ui = new WidgetUI(shadow, {
    businessName,
    whatsappNumber,
    hintText,
    onSend: (text) => {
      void handleSend(text);
    },
    onClose: () => {
      if (abort) {
        abort.abort();
        abort = null;
      }
    },
  });

  async function handleSend(text: string): Promise<void> {
    if (abort) {
      abort.abort();
      abort = null;
    }

    const history = session.getHistory();
    session.push("user", text);
    ui.appendUser(text);
    ui.setBusy(true);
    streaming = false;
    abort = new AbortController();

    let assistantText = "";

    try {
      await sendChatMessage({
        apiBase,
        tenantId,
        sessionId: session.sessionId,
        message: text,
        history,
        signal: abort.signal,
        handlers: {
          onToken: (token) => {
            if (!streaming) {
              ui.beginAssistantStream();
              streaming = true;
            }
            assistantText += token;
            ui.appendAssistantToken(token);
          },
          onDone: (cards) => {
            if (!streaming) {
              // done without tokens — still close cleanly
              ui.beginAssistantStream();
              streaming = true;
            }
            ui.endAssistantStream(cards);
            streaming = false;
            if (assistantText.trim()) {
              session.push("assistant", assistantText.trim());
            }
          },
        },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // User closed / superseded — don't show a scary error
        if (streaming) {
          ui.endAssistantStream([]);
          streaming = false;
        }
      } else {
        if (streaming) {
          ui.endAssistantStream([]);
          streaming = false;
        }
        ui.appendError(
          "Hubo un problema, intentá de nuevo en un momento",
        );
        console.warn("[recepcionista] chat error:", err);
      }
    } finally {
      abort = null;
      streaming = false;
      ui.setBusy(false);
    }
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
