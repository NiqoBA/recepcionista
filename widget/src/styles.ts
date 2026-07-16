/**
 * Widget styles — injected as a single <style> inside the Shadow Root.
 * Palette: ink + seafoam accent on white (avoids generic purple / cream AI looks).
 */
export const WIDGET_CSS = `
:host {
  all: initial;
  font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
}

*, *::before, *::after {
  box-sizing: border-box;
}

.rw-root {
  --rw-ink: #14213d;
  --rw-ink-soft: #3a4458;
  --rw-muted: #6b7280;
  --rw-line: #e5e7eb;
  --rw-bg: #ffffff;
  --rw-bg-soft: #f4f6f8;
  --rw-accent: #0f766e;
  --rw-accent-hover: #0d9488;
  --rw-user: #14213d;
  --rw-bot: #f4f6f8;
  --rw-danger: #9f1239;
  --rw-shadow: 0 12px 40px rgba(20, 33, 61, 0.18);
  --rw-radius: 16px;
  --rw-panel-w: min(380px, calc(100vw - 24px));
  --rw-panel-h: min(560px, calc(100vh - 100px));
  position: fixed;
  z-index: 2147483000;
  inset: auto 16px 16px auto;
  color: var(--rw-ink);
  line-height: 1.45;
  font-size: 14px;
}

.rw-bubble {
  width: 56px;
  height: 56px;
  border: 2px solid rgba(255, 255, 255, 0.9);
  border-radius: 50%;
  background: #ffffff;
  color: var(--rw-ink);
  cursor: pointer;
  display: grid;
  place-items: center;
  box-shadow: var(--rw-shadow);
  transition: transform 0.15s ease, background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.rw-bubble:hover {
  transform: scale(1.04);
  background: #f4f6f8;
  color: var(--rw-accent);
}

.rw-bubble:focus-visible {
  outline: 2px solid var(--rw-accent);
  outline-offset: 3px;
}

.rw-bubble svg {
  width: 26px;
  height: 26px;
  fill: currentColor;
}

.rw-panel {
  display: none;
  flex-direction: column;
  width: var(--rw-panel-w);
  height: var(--rw-panel-h);
  margin-bottom: 12px;
  background: var(--rw-bg);
  border: 1px solid var(--rw-line);
  border-radius: var(--rw-radius);
  box-shadow: var(--rw-shadow);
  overflow: hidden;
}

.rw-root.is-open .rw-panel {
  display: flex;
}

.rw-root.is-open .rw-bubble {
  background: var(--rw-accent);
  color: #fff;
  border-color: var(--rw-accent);
}
.rw-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 16px;
  background: var(--rw-ink);
  color: #fff;
}

.rw-header-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.rw-header-sub {
  margin: 2px 0 0;
  font-size: 11px;
  opacity: 0.75;
  font-weight: 400;
}

.rw-close {
  border: none;
  background: transparent;
  color: #fff;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 20px;
  line-height: 1;
  opacity: 0.85;
}

.rw-close:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.1);
}

.rw-messages {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  background: var(--rw-bg-soft);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rw-msg {
  max-width: 88%;
  padding: 10px 12px;
  border-radius: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}

.rw-msg--user {
  align-self: flex-end;
  background: var(--rw-user);
  color: #fff;
  border-bottom-right-radius: 4px;
}

.rw-msg--assistant {
  align-self: flex-start;
  background: var(--rw-bot);
  color: var(--rw-ink);
  border: 1px solid var(--rw-line);
  border-bottom-left-radius: 4px;
}

.rw-msg--cta {
  font-size: 13px;
}

.rw-msg--cta strong {
  font-weight: 700;
}

.rw-msg--error {
  align-self: stretch;
  max-width: 100%;
  background: #fff1f2;
  color: var(--rw-danger);
  border: 1px solid #fecdd3;
}

.rw-msg-block {
  align-self: flex-start;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 92%;
}

.rw-cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rw-card {
  background: #fff;
  border: 1px solid var(--rw-line);
  border-radius: 10px;
  padding: 10px 12px;
}

.rw-card-title {
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--rw-ink);
}

.rw-card-price {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--rw-accent);
  font-weight: 600;
}

.rw-card-link {
  display: inline-block;
  font-size: 12px;
  color: var(--rw-ink);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.rw-card-link:hover {
  color: var(--rw-accent);
}

.rw-typing {
  align-self: flex-start;
  display: none;
  gap: 4px;
  padding: 10px 14px;
  background: #fff;
  border: 1px solid var(--rw-line);
  border-radius: 12px;
}

.rw-typing.is-on {
  display: inline-flex;
}

.rw-typing span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--rw-muted);
  animation: rw-bounce 1.2s infinite ease-in-out;
}

.rw-typing span:nth-child(2) { animation-delay: 0.15s; }
.rw-typing span:nth-child(3) { animation-delay: 0.3s; }

@keyframes rw-bounce {
  0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
  40% { transform: translateY(-4px); opacity: 1; }
}

.rw-composer {
  display: flex;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid var(--rw-line);
  background: #fff;
}

.rw-input {
  flex: 1;
  border: 1px solid var(--rw-line);
  border-radius: 10px;
  padding: 10px 12px;
  font: inherit;
  color: var(--rw-ink);
  background: var(--rw-bg-soft);
  outline: none;
  resize: none;
  min-height: 42px;
  max-height: 96px;
}

.rw-input:focus {
  border-color: var(--rw-accent);
  background: #fff;
}

.rw-send {
  border: none;
  border-radius: 10px;
  padding: 0 14px;
  background: var(--rw-accent);
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.rw-send:hover:not(:disabled) {
  background: var(--rw-accent-hover);
}

.rw-send:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.rw-whatsapp {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0 12px 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #25d366;
  color: #fff;
  font: inherit;
  font-weight: 600;
  font-size: 13px;
  text-decoration: none;
  transition: background 0.15s ease, transform 0.15s ease;
}

.rw-whatsapp:hover {
  background: #1ebe57;
  transform: translateY(-1px);
}

.rw-whatsapp:focus-visible {
  outline: 2px solid var(--rw-accent);
  outline-offset: 2px;
}

.rw-whatsapp svg {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}

.rw-hint {
  position: absolute;
  right: 68px;
  bottom: 8px;
  max-width: min(240px, calc(100vw - 88px));
  padding: 10px 28px 10px 12px;
  background: var(--rw-ink);
  color: #fff;
  border-radius: 12px;
  box-shadow: var(--rw-shadow);
  font-size: 13px;
  line-height: 1.35;
  opacity: 0;
  transform: translateX(6px);
  pointer-events: none;
  visibility: hidden;
  transition: opacity 0.22s ease, transform 0.22s ease, visibility 0.22s;
  z-index: 2;
}

.rw-hint.is-visible {
  opacity: 1;
  transform: translateX(0);
  pointer-events: auto;
  visibility: visible;
}

.rw-hint::after {
  content: "";
  position: absolute;
  right: -5px;
  bottom: 18px;
  width: 10px;
  height: 10px;
  background: var(--rw-ink);
  transform: rotate(45deg);
  border-radius: 1px;
}

.rw-hint-text {
  display: block;
}

.rw-hint-close {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.75);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  display: grid;
  place-items: center;
  padding: 0;
}

.rw-hint-close:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.12);
}

.rw-root.is-open .rw-hint {
  display: none;
}

@media (max-width: 480px) {
  .rw-root {
    inset: auto 0 0 0;
    padding: 0;
  }

  .rw-bubble {
    position: absolute;
    right: 16px;
    bottom: 16px;
  }

  .rw-hint {
    right: 80px;
    bottom: 24px;
    max-width: min(220px, calc(100vw - 100px));
  }

  .rw-root.is-open .rw-bubble {
    display: none;
  }

  .rw-panel {
    width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    margin: 0;
    border-radius: 0;
    border: none;
  }
}
`;
