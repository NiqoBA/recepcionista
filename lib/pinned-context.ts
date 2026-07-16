export interface PinnedItem {
  source_url: string;
  title: string;
  chunk_ids: string[];
}

export interface PinnedContextState {
  items: PinnedItem[];
  /** User turn number when pins were last refreshed with non-empty refs */
  pinned_at_user_turn: number | null;
}

export const EMPTY_PINNED: PinnedContextState = {
  items: [],
  pinned_at_user_turn: null,
};

/** Expire pin if more than this many user turns passed without re-citation */
export const PIN_EXPIRE_AFTER_USER_TURNS = 3;

export function parsePinnedContext(raw: unknown): PinnedContextState {
  if (!raw || typeof raw !== "object") return { ...EMPTY_PINNED, items: [] };
  const obj = raw as Record<string, unknown>;
  const itemsRaw = Array.isArray(obj.items) ? obj.items : [];
  const items: PinnedItem[] = [];
  for (const row of itemsRaw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.source_url !== "string" || !r.source_url) continue;
    items.push({
      source_url: r.source_url,
      title: typeof r.title === "string" ? r.title : r.source_url,
      chunk_ids: Array.isArray(r.chunk_ids)
        ? r.chunk_ids.filter((id): id is string => typeof id === "string")
        : [],
    });
  }
  const turn = obj.pinned_at_user_turn;
  return {
    items,
    pinned_at_user_turn: typeof turn === "number" ? turn : null,
  };
}

/**
 * After a turn with refs=[]: clear pin if it is older than PIN_EXPIRE_AFTER_USER_TURNS.
 * Age = currentUserTurn - pinned_at_user_turn (turns since last citation refresh).
 */
export function shouldExpirePin(
  pinned: PinnedContextState,
  currentUserTurn: number,
): boolean {
  if (pinned.items.length === 0 || pinned.pinned_at_user_turn === null) {
    return false;
  }
  const age = currentUserTurn - pinned.pinned_at_user_turn;
  return age > PIN_EXPIRE_AFTER_USER_TURNS;
}

export function buildPinnedFromRefs(
  refs: Array<{ title: string; url: string }>,
  chunkIdsByUrl: Map<string, string[]>,
  currentUserTurn: number,
): PinnedContextState {
  return {
    items: refs.map((r) => ({
      source_url: r.url,
      title: r.title,
      chunk_ids: chunkIdsByUrl.get(r.url) ?? [],
    })),
    pinned_at_user_turn: currentUserTurn,
  };
}
