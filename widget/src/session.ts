export type ChatRole = "user" | "assistant";

export interface HistoryTurn {
  role: ChatRole;
  content: string;
}

/**
 * In-memory session for one widget mount.
 * session_id is created once and never written to localStorage.
 */
export class WidgetSession {
  readonly sessionId: string;
  private readonly turns: HistoryTurn[] = [];

  constructor() {
    this.sessionId = crypto.randomUUID();
  }

  /** Prior turns only (does not include the message about to be sent). */
  getHistory(): HistoryTurn[] {
    return this.turns.map((t) => ({ ...t }));
  }

  push(role: ChatRole, content: string): void {
    this.turns.push({ role, content });
  }
}
