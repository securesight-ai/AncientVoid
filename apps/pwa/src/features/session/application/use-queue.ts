import { useEffect, useMemo, useState } from "preact/hooks";
import type { QueuedPrompt } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "./ports.ts";

/** Takt, in dem die Vorgemerkten beim Hub nachgefragt werden. */
const QUEUE_POLL_MS = 2500;

/** Die Aufrufe der Warteschlange einer Sitzung (ADR-0085) — die Ansicht ruft nur diese, nie den Client. */
export function queueActions(api: SessionAwareApi, sessionId: string) {
  return {
    list: () => api.sessionQueue(sessionId),
    remove: (id: string) => api.removeQueued(sessionId, id),
    sendNow: (id: string) => api.sendQueuedNow(sessionId, id),
    edit: (id: string, patch: { move: "front" | "back" } | { text: string }) => api.editQueued(sessionId, id, patch),
  };
}

export type QueueActions = ReturnType<typeof queueActions>;

/**
 * Die vorgemerkten Nachrichten, alle 2,5 s vom Hub geholt. Ein Fehlschlag lässt die Liste stehen
 * (BUG-0045), der nächste Takt holt nach. `merge` entscheidet, ob der neue Stand die alte Referenz
 * ersetzt (QueueList hält sie bei gleichem Inhalt, damit nichts neu zeichnet).
 */
export function useQueuedPrompts(
  api: SessionAwareApi,
  sessionId: string,
  refreshKey: number,
  merge: (prev: QueuedPrompt[], list: QueuedPrompt[]) => QueuedPrompt[] = (_prev, list) => list,
) {
  const [items, setItems] = useState<QueuedPrompt[]>([]);
  const actions = useMemo(() => queueActions(api, sessionId), [api, sessionId]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      actions
        .list()
        .then((list) => alive && setItems((prev) => merge(prev, list)))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, QUEUE_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [actions, refreshKey]);
  const reload = () => {
    void actions.list().then((list) => setItems(list)).catch(() => undefined);
  };
  return { items, setItems, reload, actions };
}
