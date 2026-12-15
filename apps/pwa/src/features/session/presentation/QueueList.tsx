import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { type QueuedPrompt } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "../application/ports.ts";
import { Button } from "../../../shared/ui/index.ts";
import { queueOrder } from "../domain/pending-own.ts";
import { tSession } from "../i18n.ts";

/**
 * EPIC-P15 T15.3: vorgemerkte Nachrichten — gehen der Reihe nach raus, sobald der Zug endet.
 * BUG-0114: zusätzlich je Eintrag sofort in den laufenden Zug sendbar.
 * ADR-0085: derselbe Eintrag lässt sich nachträglich umhängen (↑/↓ — "der Nächste" sein) und
 * in seinem Text ändern, solange er noch nicht unterwegs ist. Beides wirkt auf die Reihe,
 * wie sie der Hub hält; die Liste hier ist Ansicht, nicht Entscheidung.
 */
/**
 * Nutzerfund 23.11.2026 (PC): „Jetzt senden“ gab nur einen Fehler, wenn der
 * Adapter mitten im Zug gar nichts annehmen kann (Pi seit BUG-0261: lenken heißt
 * nächster Zug — ein zweiter Lauf auf derselben Sitzung überschreibt die Dateien).
 * Ein Knopf, der nur scheitern kann, ist kein Angebot: dann steht der Grund da,
 * und die Vormerkung geht von selbst raus, sobald der Zug endet.
 */
export function sendNowPossible(working: boolean, steerable: boolean): boolean {
  return !working || steerable;
}

export function QueueList({ sessionId, api, refreshKey, working = false, steerable = true }: { sessionId: string; api: SessionAwareApi; refreshKey: number; working?: boolean; steerable?: boolean }) {
  const [items, setItems] = useState<QueuedPrompt[]>([]);
  const [error, setError] = useState("");
  /** Fehlgeschlagene Aktion nachschlagen — der Nutzer sieht den Grund und kann
   * dieselbe Aktion erneut auslosen, statt ratlos vor derselben Zeile zu sitzen. */
  const [retry, setRetry] = useState<null | (() => void)>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .sessionQueue(sessionId)
        .then((list) =>
          alive &&
          setItems((prev) =>
            prev.length === list.length && prev.every((p, i) => p.id === list[i]!.id && p.delivery === list[i]!.delivery) ? prev : list,
          ),
        )
        .catch(() => undefined); // ein Fehlschlag lässt die Liste stehen (BUG-0045)
    void load();
    const timer = setInterval(load, 2500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [sessionId, api, refreshKey]);
  if (items.length === 0) return null;
  const sorted = queueOrder(items);
  /** Ein aelterer Hub (vor Migration 35) liefert keine Position — dann sind Text-
   *  und Reihen-Aenderung nicht moeglich, und die Knopfe bleiben zu (fail loud, nicht kaputt). */
  const speaksQueueOrder = items.length > 0 && items.every((q) => typeof q.position === "number");
  const replace = (list: QueuedPrompt[]) => setItems(list);
  const remove = (item: QueuedPrompt) => {
    setError("");
    setRetry(null);
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    void api.removeQueued(sessionId, item.id).catch((err: unknown) => {
      // 404 = schon weg (gesendet oder anderswo gestrichen) — alles andere ehrlich zurückstellen.
      if ((err as { status?: unknown })?.status === 404) return;
      setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [...prev, item].sort((a, b) => a.createdAt.localeCompare(b.createdAt))));
      setError(tSession("session.remove_failed_kept"));
      setRetry(() => () => remove(item));
    });
  };
  const sendNow = (item: QueuedPrompt) => {
    setError("");
    setRetry(null);
    void api
      .sendQueuedNow(sessionId, item.id)
      .then(() => setItems((prev) => prev.filter((i) => i.id !== item.id)))
      // 422 trägt den Ablehnungsgrund (Error-Message); der Hub hat die Nachricht dann wieder vorgemerkt.
      .catch((err) => {
        const grund = err instanceof Error && err.message && !/^\d/.test(err.message) ? err.message : tSession("session.send_failed");
        // Der Hub hat sie nicht mehr — dann zeigen wir sie auch nicht mehr als
        // „vorgemerkt“ an (sonst steht eine tote Zeile mit einem Grund, der
        // niemandem hilft).
        if (grund.includes("nicht mehr in der Warteschlange")) {
          setItems((prev) => prev.filter((q) => q.id !== item.id));
          setError("");
          setRetry(null);
          return;
        }
        setError(`${grund} — die Nachricht bleibt vorgemerkt.`);
        setRetry(() => () => sendNow(item));
      });
  };
  /** ADR-0085: umhängen. Optimistisch, damit die Reihe sofort der gewählten folgt. */
  const move = (item: QueuedPrompt, where: "front" | "back") => {
    setError("");
    setRetry(null);
    const idx = sorted.findIndex((q) => q.id === item.id);
    const to = where === "front" ? 0 : sorted.length - 1;
    if (idx === to) return;
    const next = [...sorted];
    next.splice(idx, 1);
    next.splice(to, 0, item);
    replace(next.map((q, i) => ({ ...q, position: i })));
    void api.editQueued(sessionId, item.id, { move: where }).catch(() => {
      setError(tSession("session.requeue_failed"));
      setRetry(() => () => move(item, where));
      void api.sessionQueue(sessionId).then((list) => replace(list)).catch(() => undefined);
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
    setError("");
    setRetry(null);
    replace(items.map((q) => (q.id === bearbeitet.id ? { ...q, text } : q)));
    void api.editQueued(sessionId, bearbeitet.id, { text }).catch(() => {
      setError(tSession("session.change_failed_kept"));
      setRetry(() => () => saveEdit({ id: bearbeitet.id, text }));
      void api.sessionQueue(sessionId).then((list) => replace(list)).catch(() => undefined);
    });
  };
  return (
    <div class="queue-list" aria-label={tSession("session.preset")}>
      <div class="queue-title dim">{tSession("session.preset_open")}{sorted.length}{tSession("session.goes_out_when_turn_ends")}</div>
      {error && (
        <div class="queue-error" role="alert">
          <span>{error}</span>
          {retry && (
            <button class="queue-retry" type="button" data-testid="queue-retry" onClick={retry}>
              {tSession("session.queue_retry")}
            </button>
          )}
        </div>
      )}
      {sorted.map((item, i) => (
        <div key={item.id} class="queue-item">
          <span class="queue-pos dim">{i + 1}.</span>
          {editing?.id === item.id ? (
            <div class="queue-edit">
              <textarea
                class="queue-edit-input"
                aria-label={tSession("session.queue_edit", { "n": i + 1 })}
                value={editing.text}
                rows={3}
                onInput={(e) => setEditing({ id: item.id, text: (e.target as HTMLTextAreaElement).value })}
              />
              <div class="queue-edit-actions">
                <Button variant="primary" data-testid="queue-edit-save" onClick={() => saveEdit()}>
                  {t("common.save")}
                </Button>
                <Button onClick={() => setEditing(null)}>
                  {t("common.cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <span class="queue-text">{item.text.length > 140 ? `${item.text.slice(0, 139)}…` : item.text}</span>
              {item.delivery === "unknown" && <span role="alert">{tSession("session.assumption_unclear")}</span>}
              {/* ADR-0085 + eigener Review: die Knöpfe unter dem Text — sonst bleibt auf
                  dem Handy (390 px) nur eine fünfzehn Zeichen lange Textspur übrig. */}
              <span class="queue-actions">
                {sendNowPossible(working, steerable) ? (
                  <button
                    disabled={item.delivery === "unknown"}
                    class="icon-action queue-send"
                    type="button"
                    data-testid="queue-send-now"
                    aria-label={tSession("session.queue_send_now", { "n": i + 1 })}
                    title={tSession("session.send_into_running_turn")}
                    onClick={() => sendNow(item)}
                  >
                    ➤
                  </button>
                ) : (
                  <span class="queue-wait" title={tSession("session.queue_waits_turn_hint")}>
                    {tSession("session.queue_waits_turn")}
                  </span>
                )}
                {/* ADR-0085: der Nächste in der Reihe werden — oder zurückfallen. */}
                <button
                  disabled={i === 0 || item.delivery === "unknown" || !speaksQueueOrder}
                  class={`icon-action${i === 0 ? " queue-out" : ""}`}
                  type="button"
                  data-testid="queue-move-front"
                  aria-hidden={i === 0 ? "true" : undefined}
                  tabIndex={i === 0 ? -1 : undefined}
                  aria-label={tSession("session.queue_send_next", { "n": i + 1 })}
                  title={speaksQueueOrder ? tSession("session.send_next_now") : tSession("session.hub_cannot_queue")}
                  onClick={() => move(item, "front")}
                >
                  ↑
                </button>
                <button
                  disabled={i === sorted.length - 1 || item.delivery === "unknown" || !speaksQueueOrder}
                  class={`icon-action${i === sorted.length - 1 ? " queue-out" : ""}`}
                  type="button"
                  data-testid="queue-move-back"
                  aria-hidden={i === sorted.length - 1 ? "true" : undefined}
                  tabIndex={i === sorted.length - 1 ? -1 : undefined}
                  aria-label={tSession("session.queue_to_back", { "n": i + 1 })}
                  title={speaksQueueOrder ? tSession("session.to_back") : tSession("session.hub_cannot_queue")}
                  onClick={() => move(item, "back")}
                >
                  ↓
                </button>
                <button
                  disabled={item.delivery === "unknown" || !speaksQueueOrder}
                  class="icon-action queue-edit-glyph"
                  type="button"
                  data-testid="queue-edit"
                  aria-label={tSession("session.queue_edit", { "n": i + 1 })}
                  title={speaksQueueOrder ? tSession("session.edit_text") : tSession("session.hub_cannot_update")}
                  onClick={() => setEditing({ id: item.id, text: item.text })}
                >
                  <span class="queue-edit-word">{tSession("session.queue_edit_word")}</span>
                </button>
                <button class="icon-action danger" type="button" aria-label={tSession("session.queue_remove", { "n": i + 1 })} title={tSession("session.strikethrough")} onClick={() => remove(item)}>
                  ✕
                </button>
              </span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
