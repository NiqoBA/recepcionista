"use client";

import { useEffect } from "react";

interface WidgetEmbedProps {
  tenantId: string;
  businessName: string;
  whatsappNumber: string;
  hintText?: string;
  /** Empty / omit → same-origin `/api/chat`. */
  apiBase?: string;
}

/**
 * Injects /widget.js with data-* attrs on a real DOM script tag.
 * next/script can omit custom data attributes from the injected element,
 * which breaks the widget boot (it reads data-tenant-id from the script).
 */
export function WidgetEmbed({
  tenantId,
  businessName,
  whatsappNumber,
  hintText,
  apiBase = "",
}: WidgetEmbedProps) {
  useEffect(() => {
    const existing = document.querySelector(
      `script[data-tenant-id="${tenantId}"][src="/widget.js"]`,
    );
    if (existing) return;

    const script = document.createElement("script");
    script.src = "/widget.js";
    script.async = true;
    script.dataset.tenantId = tenantId;
    script.dataset.businessName = businessName;
    script.dataset.whatsappNumber = whatsappNumber;
    script.dataset.apiBase = apiBase;
    if (hintText) script.dataset.hintText = hintText;
    document.body.appendChild(script);

    return () => {
      script.remove();
      document.getElementById("recepcionista-widget-root")?.remove();
    };
  }, [tenantId, businessName, whatsappNumber, hintText, apiBase]);

  return null;
}
