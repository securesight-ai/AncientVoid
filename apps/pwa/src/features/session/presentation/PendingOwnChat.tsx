import { t } from "../../../shared/i18n/index.ts";
import type { SessionAwareApi } from "../application/ports.ts";
import { usePendingOwn, type QueueRefresh } from "../application/use-queue.ts";
import { Button } from "../../../shared/ui/index.ts";
import { pendingOwnRows } from "../domain/pending-own.ts";
import { tSession } from "../i18n.ts";

/**
 * BUG-0280: Die eigene Vorgemerke steht als eigene Zeile mit Status im Chat —
 * bisher gab es sie nur im Streifen unterhalb, und die lange Eingabe war im
 * Chat unsichtbar, bis sie rausging. Der Streifen bleibt die Verwaltung
 * (Umhängen, Jetzt senden); diese Zeilen zeigen in voller Länge, was wartet,
 * und lassen es bearbeiten und streichen. Ansicht, nicht Entscheidung — der
 * Hub führt die Reihe (ADR-0085).
 */
export function PendingOwnChat({ sessionId, api, refresh }: { sessionId: string; api: SessionAwareApi; refresh: QueueRefresh }) {
  const { items, error, editing, setEditing, remove, saveEdit } = usePendingOwn(api, sessionId, refresh);
  const rows = pendingOwnRows(items);
  if (rows.length === 0) return null;
  return (
    <div class="pending-own" aria-label={tSession("session.preset")}>
      {error && <div class="queue-error" role="alert">{error}</div>}
      {rows.map((row, i) => (
        <div key={row.id} class="pending-own-row" data-testid="pending-own-row">
          <div class="dim pending-own-meta">
            <span>{tSession("session.you_suffix", { "suffix": "" })} · {row.status === "unknown" ? tSession("session.assumption_unclear") : tSession("session.queue_waits_turn")}</span>
          </div>
          {editing?.id === row.id ? (
            <div class="queue-edit">
              <textarea
                class="queue-edit-input"
                data-testid="pending-own-edit-input"
                aria-label={tSession("session.queue_edit", { "n": i + 1 })}
                value={editing.text}
                rows={3}
                onInput={(e) => setEditing({ id: row.id, text: (e.target as HTMLTextAreaElement).value })}
              />
              <div class="queue-edit-actions">
                <Button variant="primary" data-testid="pending-own-edit-save" onClick={() => saveEdit(row.id, editing.text)}>
                  {t("common.save")}
                </Button>
                <Button onClick={() => setEditing(null)}>
                  {t("common.cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div class="pending-own-text">{row.text}</div>
              <div class="pending-own-actions">
                <Button data-testid="pending-own-edit" onClick={() => setEditing({ id: row.id, text: row.text })}>{tSession("session.queue_edit_word")}</Button>
                <Button data-testid="pending-own-remove" onClick={() => remove(row.id)}>{tSession("session.strikethrough")}</Button>
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
