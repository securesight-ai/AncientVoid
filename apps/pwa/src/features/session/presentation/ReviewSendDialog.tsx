import { t } from "../../../shared/i18n/index.ts";
import { Sheet } from "../../../shared/ui/index.ts";
import { type SessionRecord } from "../domain/session-dto.ts";
import { tSession } from "../i18n.ts";

export function ReviewSendDialog({ session, sessions, count, targetSessionId, onTarget, preview, error, busy, onClose, onSend }: {
  session: SessionRecord;
  sessions: SessionRecord[] | null;
  count: number;
  targetSessionId: string;
  onTarget: (id: string) => void;
  preview: string | null;
  error: string | null;
  busy: boolean;
  onClose: () => void;
  onSend: () => void;
}) {
  const targetLabel = sessions?.find((s) => s.id === targetSessionId);
  return (
    <Sheet open onClose={onClose} label={tSession("session.batch_send")} variant="modal" testid="modal" class="review-send-dialog">
      <h3>{tSession("session.batch_send_open")}{count} {tSession("session.findings_close")}</h3>
      <label class="review-recipient">
        {tSession("session.recipient")}
        <select value={targetSessionId} onChange={(e) => onTarget((e.target as HTMLSelectElement).value)}>
          <option value={session.id}>{session.title ?? session.id.slice(0, 8)} · {session.adapter} {tSession("session.this_session")}</option>
          {sessions
            ?.filter((s) => s.id !== session.id)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.title ?? s.id.slice(0, 8)} · {s.adapter}
              </option>
            ))}
        </select>
      </label>
      <pre class="review-prompt-preview mono">{preview ?? tSession("session.preview_loading")}</pre>
      {error && <div class="review-warn">{error}</div>}
      <div class="modal-actions">
        <button onClick={onClose}>{t("common.cancel_lower")}</button>
        <button class="review-send-btn" disabled={busy || !preview} onClick={onSend}>
          {busy ? tSession("session.sending") : tSession("session.send_to", { "target": targetLabel?.title?.slice(0, 24) ?? targetSessionId.slice(0, 8) })}
        </button>
      </div>
    </Sheet>
  );
}
