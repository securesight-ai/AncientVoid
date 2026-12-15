import { t } from "../../../shared/i18n/index.ts";
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import { type ReviewNoteStatus, type ReviewNoteView } from "../domain/diff-dto.ts";
import { sideLabel } from "./review-labels.ts";
import { tSession } from "../i18n.ts";

const statusLabel: Record<ReviewNoteStatus, string> = { draft: "Entwurf", sent: tSession("session.sent"), open: t("common.open_count"), done: t("session.done") };

export function ReviewNoteCard({ note, sendable, selected, onSelect, onStatus, onEdit, onDelete }: {
  note: ReviewNoteView;
  sendable: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onStatus: (status: "open" | "done") => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div class={`review-note ${note.anchorState === "stale" ? "stale" : ""}`}>
      <label >
        <input
          type="checkbox"
          disabled={!sendable}
          checked={selected}
          onChange={(e) => onSelect((e.target as HTMLInputElement).checked)}
        />
      </label>
      <div class="review-note-body">
        <div class="mono review-note-ref">
          {note.anchor.path} · {sideLabel(note.anchor.side)} {note.anchor.startLine === note.anchor.endLine ? tSession("session.line_n", { "n": note.anchor.startLine }) : tSession("session.lines_range", { "a": note.anchor.startLine, "b": note.anchor.endLine })}
          {note.basis.scope.kind === "commit" ? ` · Commit ${note.basis.scope.sha.slice(0, 8)}` : tSession("session.uncommitted_suffix")}
        </div>
        <div class="review-note-text">{note.text}</div>
        <div class="review-note-meta">
          <span class={`review-status ${note.status}`}>{statusLabel[note.status]}</span>
          {note.anchorState === "stale" && <span class="review-stale-badge" title={note.staleReason ?? ""}>{tSession("session.outdated_colon")} {note.staleReason}</span>}
          {note.anchorState === "unclear" && <span class="review-unclear-badge" title={note.staleReason ?? ""}>{tSession("session.anchor_unclear")} {note.staleReason}</span>}
          {note.sendDetail && <span class="review-warn-inline">{note.sendDetail}</span>}
          {note.sentAt && <span class="dim">{tSession("session.sent")} {fmtDateTime(note.sentAt)}</span>}
        </div>
      </div>
      <div class="review-note-actions">
        {(note.status === "sent" || note.status === "draft") && (
          <button onClick={() => onStatus("open")}>{t("common.open_count")}</button>
        )}
        {note.status !== "done" && (
          <button onClick={() => onStatus("done")}>{t("session.done")}</button>
        )}
        <button onClick={onEdit}>
          {t("common.edit_lower")}
        </button>
        <button onClick={onDelete}>{t("common.delete_lower")}</button>
      </div>
    </div>
  );
}
