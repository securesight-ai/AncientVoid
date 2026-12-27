import { t } from "../../../shared/i18n/index.ts";
import type { SessionAwareApi } from "../application/ports.ts";
import { useQueueList, type QueueRefresh } from "../application/use-queue.ts";
import { Button } from "../../../shared/ui/index.ts";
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

export function QueueList({ sessionId, api, refresh, working = false, steerable = true }: { sessionId: string; api: SessionAwareApi; refresh: QueueRefresh; working?: boolean; steerable?: boolean }) {
  const { items, sorted, error, retry, editing, setEditing, remove, sendNow, move, saveEdit } = useQueueList(api, sessionId, refresh);
  if (items.length === 0) return null;
  /** Ein aelterer Hub (vor Migration 35) liefert keine Position — dann sind Text-
   *  und Reihen-Aenderung nicht moeglich, und die Knopfe bleiben zu (fail loud, nicht kaputt). */
  const speaksQueueOrder = items.length > 0 && items.every((q) => typeof q.position === "number");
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
