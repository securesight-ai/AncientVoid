import { useEffect, useMemo, useState } from "preact/hooks";
import { queueOrder } from "../domain/pending-own.ts";
import type { QueuedPrompt } from "../domain/session-dto.ts";
import { tSession } from "../i18n.ts";
import type { SessionAwareApi } from "./ports.ts";

/** Takt, in dem die Vorgemerkten beim Hub nachgefragt werden. */
const QUEUE_POLL_MS = 2500;

/** Die Aufrufe der Warteschlange einer Sitzung (ADR-0085), an die Sitzung gebunden. */
function queueActions(api: SessionAwareApi, sessionId: string) {
  return {
    list: () => api.sessionQueue(sessionId),
    remove: (id: string) => api.removeQueued(sessionId, id),
    sendNow: (id: string) => api.sendQueuedNow(sessionId, id),
    edit: (id: string, patch: { move: "front" | "back" } | { text: string }) => api.editQueued(sessionId, id, patch),
  };
}

/**
 * Die vorgemerkten Nachrichten, alle 2,5 s vom Hub geholt. Ein Fehlschlag lässt die Liste stehen
 * (BUG-0045), der nächste Takt holt nach. `merge` entscheidet, ob der neue Stand die alte Referenz
 * ersetzt (QueueList hält sie bei gleichem Inhalt, damit nichts neu zeichnet).
 */
function useQueuedPrompts(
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


/** Gleicher Inhalt, gleiche Referenz: die Liste zeichnet nicht neu, wenn sich nichts geändert hat. */
const keepIfSame = (prev: QueuedPrompt[], list: QueuedPrompt[]) =>
  prev.length === list.length && prev.every((p, i) => p.id === list[i]!.id && p.delivery === list[i]!.delivery) ? prev : list;

/**
 * Die Verwaltung der Vorgemerkten (Streifen unter dem Chat): Streichen, „Jetzt senden“, Umhängen (↑/↓) und
 * Text ändern. Alles wirkt zuerst auf die Ansicht und geht dann zum Hub; scheitert es, steht der Grund da, und
 * `retry` wiederholt dieselbe Aktion (der Nutzer sitzt nicht ratlos vor derselben Zeile).
 */
export function useQueueList(api: SessionAwareApi, sessionId: string, refreshKey: number) {
  const queue = useQueuedPrompts(api, sessionId, refreshKey, keepIfSame);
  const { items, setItems, reload, actions } = queue;
  const [error, setError] = useState("");
  const [retry, setRetry] = useState<null | (() => void)>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const sorted = queueOrder(items);
  const clear = () => {
    setError("");
    setRetry(null);
  };

  const remove = (item: QueuedPrompt) => {
    clear();
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    void actions.remove(item.id).catch((err: unknown) => {
      // 404 = schon weg (gesendet oder anderswo gestrichen) — alles andere ehrlich zurückstellen.
      if ((err as { status?: unknown })?.status === 404) return;
      setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [...prev, item].sort((a, b) => a.createdAt.localeCompare(b.createdAt))));
      setError(tSession("session.remove_failed_kept"));
      setRetry(() => () => remove(item));
    });
  };

  const sendNow = (item: QueuedPrompt) => {
    clear();
    void actions
      .sendNow(item.id)
      .then(() => setItems((prev) => prev.filter((i) => i.id !== item.id)))
      // 422 trägt den Ablehnungsgrund (Error-Message); der Hub hat die Nachricht dann wieder vorgemerkt.
      .catch((err) => {
        const grund = err instanceof Error && err.message && !/^\d/.test(err.message) ? err.message : tSession("session.send_failed");
        // Der Hub hat sie nicht mehr — dann zeigen wir sie auch nicht mehr als „vorgemerkt“ an
        // (sonst steht eine tote Zeile mit einem Grund, der niemandem hilft).
        if (grund.includes("nicht mehr in der Warteschlange")) {
          setItems((prev) => prev.filter((q) => q.id !== item.id));
          clear();
          return;
        }
        setError(`${grund} — die Nachricht bleibt vorgemerkt.`);
        setRetry(() => () => sendNow(item));
      });
  };

  /** ADR-0085: umhängen. Optimistisch, damit die Reihe sofort der gewählten folgt. */
  const move = (item: QueuedPrompt, where: "front" | "back") => {
    clear();
    const idx = sorted.findIndex((q) => q.id === item.id);
    const to = where === "front" ? 0 : sorted.length - 1;
    if (idx === to) return;
    const next = [...sorted];
    next.splice(idx, 1);
    next.splice(to, 0, item);
    setItems(next.map((q, i) => ({ ...q, position: i })));
    void actions.edit(item.id, { move: where }).catch(() => {
      setError(tSession("session.requeue_failed"));
      setRetry(() => () => move(item, where));
      reload();
    });
  };

  /** ADR-0085: Text nachträglich ändern. */
  const saveEdit = (wiederholen?: { id: string; text: string }) => {
    const bearbeitet = wiederholen ?? editing;
    if (!bearbeitet) return;
    const text = bearbeitet.text.trim();
    const original = items.find((q) => q.id === bearbeitet.id);
    setEditing(null);
    if (!original || text === "" || text === original.text) return;
    clear();
    setItems(items.map((q) => (q.id === bearbeitet.id ? { ...q, text } : q)));
    void actions.edit(bearbeitet.id, { text }).catch(() => {
      setError(tSession("session.change_failed_kept"));
      setRetry(() => () => saveEdit({ id: bearbeitet.id, text }));
      reload();
    });
  };

  return { items, sorted, error, retry, editing, setEditing, remove, sendNow, move, saveEdit };
}

/** Die eigenen Vorgemerkten als Zeilen im Chat (BUG-0280): Streichen und Text ändern, bei Fehlschlag neu laden und den Grund zeigen. */
export function usePendingOwn(api: SessionAwareApi, sessionId: string, refreshKey: number) {
  const { items, setItems, reload, actions } = useQueuedPrompts(api, sessionId, refreshKey);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState("");
  const remove = (id: string) => {
    setError("");
    setItems((prev) => prev.filter((i) => i.id !== id));
    void actions.remove(id).catch(() => {
      reload();
      setError(tSession("session.remove_failed_kept"));
    });
  };
  const saveEdit = (id: string, draft: string) => {
    const text = draft.trim();
    const original = items.find((q) => q.id === id);
    setEditing(null);
    if (!original || text === "" || text === original.text) return;
    setError("");
    setItems((prev) => prev.map((q) => (q.id === id ? { ...q, text } : q)));
    void actions.edit(id, { text }).catch(() => {
      reload();
      setError(tSession("session.change_failed_kept"));
    });
  };
  return { items, error, editing, setEditing, remove, saveEdit };
}
