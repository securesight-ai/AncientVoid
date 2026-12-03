import type { PromptAttachment, QueueDeliveryState } from "@ancientvoid/contracts";
import type { Clock, IdFactory } from "./clock.ts";

/** EPIC-P15 T15.3: a prompt waiting for the running turn to end. */
export interface QueuedPrompt {
  delivery?: QueueDeliveryState;
  id: string;
  sessionId: string;
  text: string;
  attachments?: PromptAttachment[];
  actor: string | null;
  createdAt: string;
  /** ADR-0085: Stelle in der Warteschlange (niedrig = geht zuerst raus). */
  position: number;
}

/** Persistenz der Warteschlange — Domain kennt kein SQLite/`node:*`. */
export interface SessionQueueStore {
  maxPosition(sessionId: string): number;
  insert(item: QueuedPrompt): void;
  list(sessionId: string): QueuedPrompt[];
  updateText(sessionId: string, id: string, text: string): boolean;
  writePositions(sessionId: string, items: readonly QueuedPrompt[]): void;
  count(sessionId: string): number;
  delete(sessionId: string, id: string): boolean;
  deleteAll(sessionId: string): void;
  sessionIds(): string[];
}

/**
 * Persistent per-session prompt queue (K7: a hub restart keeps what was queued).
 * The manager takes the first entry when a turn ends; nothing here sends anything.
 * ADR-0085: Reihenfolge ist eine eigene Spalte (`position`) — der Nutzer kann umhaengen
 * und den Text nachtraeglich bearbeiten, solange der Prompt noch nicht unterwegs ist.
 */
export class SessionQueue {
  private readonly store: SessionQueueStore;
  private readonly clock: Clock;
  private readonly ids: IdFactory;

  constructor(store: SessionQueueStore, clock: Clock, ids: IdFactory) {
    this.store = store;
    this.clock = clock;
    this.ids = ids;
  }

  add(sessionId: string, text: string, attachments: PromptAttachment[] | undefined, actor: string | null): QueuedPrompt {
    // ADR-0085: neue Eintraege haengen sich hinten an; die Reihenfolge steht in der
    // `position`-Spalte, nicht mehr in der Ankunftszeit (die bleibt als Zeitstempel erhalten).
    const position = this.store.maxPosition(sessionId) + 1;
    const item: QueuedPrompt = {
      id: this.ids.newId(),
      sessionId,
      text,
      ...(attachments?.length ? { attachments } : {}),
      actor,
      createdAt: this.clock.nowIso(),
      position,
    };
    this.store.insert(item);
    return item;
  }

  list(sessionId: string): QueuedPrompt[] {
    return this.store.list(sessionId);
  }

  /** ADR-0085: der Text eines vorgemerkten Prompts wird nachtraeglich geaendert. */
  updateText(sessionId: string, id: string, text: string): boolean {
    return this.store.updateText(sessionId, id, text);
  }

  /**
   * ADR-0085: einen vorgemerkten Prompt umhaengen — "front" = der naechste, der rausgeht.
   * Positionen neu durchnummerieren statt verschieben: sonst wandern die Werte mit
   * jedem Umhaengen gegen unendlich (beobachtet im eigenen Test: -2, -1, 0).
   */
  moveTo(sessionId: string, id: string, where: "front" | "back"): boolean {
    const rows = this.list(sessionId);
    const from = rows.findIndex((q) => q.id === id);
    if (from < 0) return false;
    const to = where === "front" ? 0 : rows.length - 1;
    if (from === to) return true; // schon an der Stelle
    const next = [...rows];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    this.store.writePositions(sessionId, next);
    return true;
  }

  count(sessionId: string): number {
    return this.store.count(sessionId);
  }

  /** The oldest entry, removed in one step — an entry is sent at most once. */
  take(sessionId: string): QueuedPrompt | null {
    const first = this.list(sessionId)[0];
    if (!first) return null;
    this.store.delete(sessionId, first.id);
    return first;
  }

  /** BUG-0114: ein bestimmter Eintrag, atomar entfernt — „Jetzt senden" nimmt statt zu warten. */
  takeById(sessionId: string, id: string): QueuedPrompt | null {
    const item = this.list(sessionId).find((q) => q.id === id) ?? null;
    if (!item) return null;
    this.store.delete(sessionId, id);
    return item;
  }

  remove(sessionId: string, id: string): boolean {
    return this.store.delete(sessionId, id);
  }

  clear(sessionId: string): void {
    this.store.deleteAll(sessionId);
  }

  /** Sessions that still have entries (used after a restart). */
  sessionsWithEntries(): string[] {
    return this.store.sessionIds();
  }
}
