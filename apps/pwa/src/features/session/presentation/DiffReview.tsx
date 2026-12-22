import { t } from "../../../shared/i18n/index.ts";
import { fmtTime } from "../../../shared/i18n/format.ts";
import { useMemo, useState } from "preact/hooks";
import { type ReviewNoteView, type SessionDiffResult } from "../domain/diff-dto.ts";
import { type SessionRecord } from "../domain/session-dto.ts";
import { Button, PromptDialog } from "../../../shared/ui/index.ts";
import { DiffPane } from "./DiffPane.tsx";
import type { LinePick, ReviewHooks } from "./diff-review-types.ts";
import { pickedExcerpt } from "./review-excerpt.ts";
import { sideLabel } from "./review-labels.ts";
import { ReviewNoteCard } from "./ReviewNoteCard.tsx";
import { ReviewSendDialog } from "./ReviewSendDialog.tsx";
import { useDiffReview } from "../application/use-diff-review.ts";
import { codeHash } from "../domain/session-link.ts";
import { tSession } from "../i18n.ts";
import { useSecondOpinionLinks } from "../application/use-second-opinion.ts";
import { secondOpinionAtDiff } from "../domain/second-opinion-dto.ts";
import { SecondOpinionAction } from "./SecondOpinionAction.tsx";
import { SecondOpinionCard } from "./SecondOpinionCard.tsx";
import { useSessionFrame } from "../application/frame-context.ts";


/**
 * EPIC-P36 / ADR-0055: Review-Notizen um die bestehende Diff-Ansicht.
 * DiffPane bleibt Renderer; diese Komponente hält Auswahl, Notizen,
 * Offline-Outbox (sichtbarer Zeitstempel) und den Sammelversand über die
 * vorhandene Steer-Pipeline (Operations-ID gegen Doppelversand).
 */

const EXCERPT_MAX = 400;

export function DiffReview({ diff, session }: { diff: SessionDiffResult | null; session: SessionRecord }) {
  const sessionFrame = useSessionFrame();
  const {
    notes, skippedLines, error, outbox, noteCount, sendable, selectedNotes, selected, setSelected,
    createNote, updateNote, removeNote, setNoteStatus,
    sendOpen, setSendOpen, sendPreview, sendBusy, sendError, sessions, targetSessionId, setTargetSessionId, openSend, send,
  } = useDiffReview(session.id, diff);
  const [pickEnabled, setPickEnabled] = useState(false);
  const [picked, setPicked] = useState<ReviewHooks["picked"]>(null);
  const [pendingText, setPendingText] = useState("");
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  const secondOpinions = useSecondOpinionLinks(session.id);
  const diffStand = diff?.headSha ? { baseRef: diff.baseRef, headSha: diff.headSha } : null;

  const onLinePick = (pick: LinePick): void => {
    if (!picked || picked.path !== pick.path || picked.commit !== pick.commit) {
      setPicked({ path: pick.path, commit: pick.commit, side: pick.side, start: pick.line, end: pick.line });
      return;
    }
    // zweiter Tipp in derselben Datei → Bereich erweitern/ersetzen
    setPicked({
      path: pick.path,
      commit: pick.commit,
      side: pick.side,
      start: Math.min(picked.start, pick.line),
      end: Math.max(picked.end, pick.line),
    });
  };

  const scopeOfPicked = useMemo<ReviewNoteView["basis"]["scope"] | null>(() => {
    if (!picked) return null;
    return picked.commit ? { kind: "commit", sha: picked.commit } : { kind: "uncommitted" };
  }, [picked]);

  const startNote = (): void => {
    if (!picked || !scopeOfPicked || !diff || !pendingText.trim()) return;
    const excerpt = (pickedExcerpt(diff, picked) ?? "").slice(0, EXCERPT_MAX);
    createNote({
      basis: { baseRef: diff.baseRef, scope: scopeOfPicked },
      anchor: { path: picked.path, side: picked.side, startLine: picked.start, endLine: picked.end, excerpt },
      text: pendingText.trim(),
    });
    setPendingText("");
    setPicked(null);
    setPickEnabled(false);
  };

  const hooks: ReviewHooks = { pickEnabled, picked, onLinePick: pickEnabled ? onLinePick : undefined, noteCount };
  // window.prompt ist durch das Base-Modal ersetzt: Notiz bearbeiten trägt
  // den neuen Text ins Modal, leer lässt die Notiz unverändert.
  const [editNote, setEditNote] = useState<{ id: string; text: string } | null>(null);

  return (
    <div data-testid="diff-review">
      <div class="diff-review-toolbar">
        <Button  onClick={() => { setPickEnabled(!pickEnabled); setPicked(null); }} class={pickEnabled ? "review-pick-btn active" : "review-pick-btn"}>
          {pickEnabled ? tSession("session.choose_anchor") : tSession("session.note_on_lines")}
        </Button>
        {picked && (
          <span class="review-picked-info mono">
            {picked.path} · {sideLabel(picked.side)} {picked.start === picked.end ? tSession("session.line_picked", { "n": picked.start }) : tSession("session.lines_picked", { "a": picked.start, "b": picked.end })}
            {picked.commit ? ` · Commit ${picked.commit.slice(0, 8)}` : tSession("session.uncommitted_suffix")}
          </span>
        )}
        {picked && (
          <span class="review-note-entry">
            <input
              type="text"
              placeholder={tSession("session.note_finding_ph")}
              value={pendingText}
              maxLength={4000}
              onInput={(e) => setPendingText((e.target as HTMLInputElement).value)}
            />
            <button class="review-save-btn" disabled={!pendingText.trim()} onClick={startNote}>
              {t("common.save_lower")}
            </button>
          </span>
        )}
      </div>

      {/* EPIC-P117 T117.12: Zweitmeinung zu diesem Diff-Stand — die Taste und die Karten ihrer Aufträge. */}
      <SecondOpinionAction sessionId={session.id} kind="diff" subject={diffStand} disabledReason={tSession("session.so_no_diff")} />

      <DiffPane diff={diff} sessionId={session.id} review={hooks} />
      {secondOpinionAtDiff(secondOpinions).map((link) => (
        <SecondOpinionCard key={link.requestId} sessionId={session.id} requestId={link.requestId} />
      ))}

      <section class="review-panel">
        <h3>
          {tSession("session.review_notes")} <span class="dim">({notes.length})</span>
        </h3>
        {skippedLines > 0 && <div class="review-warn">{tSession("session.journal_contains")} {skippedLines} {tSession("session.unreadable_lines_recovery")}</div>}
        {error && <div class="review-warn">{error}</div>}
        {!online && <div class="review-warn">{tSession("session.offline_local_kept")}</div>}

        {outbox.map((entry) => (
          <div key={entry.id} class="review-note outboxed">
            <span class="review-status draft">{t("session.local_dash")} {fmtTime(entry.queuedAt, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
            <span class="dim">{tSession("session.not_yet_sent")}</span>
          </div>
        ))}

        {notes.map((note) => (
          <ReviewNoteCard
            key={note.id}
            note={note}
            sendable={sendable.some((s) => s.id === note.id)}
            selected={selected.has(note.id)}
            onSelect={(on) => {
              const next = new Set(selected);
              if (on) next.add(note.id);
              else next.delete(note.id);
              setSelected(next);
            }}
            onStatus={(status) => setNoteStatus(note.id, status)}
            onEdit={() => setEditNote({ id: note.id, text: note.text })}
            onDelete={() => removeNote(note.id)}
          />
        ))}

        <div class="review-send-bar">
          <button class="review-send-btn" disabled={selectedNotes.length === 0 || !online} onClick={() => void openSend()}>
            {selectedNotes.length > 0 ? tSession("session.collect_send", { "n": selectedNotes.length, "word": selectedNotes.length === 1 ? tSession("session.finding") : tSession("session.findings") }) : tSession("session.select_findings")}
          </button>
          {selectedNotes.length > 0 && (
            <button
              class="review-send-btn"
              data-testid="review-to-composer"
              onClick={() => {
                // EPIC-P43.5 T43.5-1: Reviewnotizen als Quellenchips dieser Session —
                // Vorschau im Composer, bewusstes Senden, excerpt wie die Notiz.
                for (const n of selectedNotes) {
                  sessionFrame.shell.addSource(session.id, {
                    id: `review:${n.id}`,
                    kind: "review",
                    label: `${n.anchor.path}:${n.anchor.startLine}${n.anchor.endLine !== n.anchor.startLine ? `–${n.anchor.endLine}` : ""}`,
                    excerpt: n.text,
                    hash: codeHash(session.id, n.anchor.path, n.anchor.startLine),
                  });
                }
                setSelected(new Set());
              }}
            >
              {selectedNotes.length} {tSession("session.into_the_composer")}
            </button>
          )}
          {!online && <span class="review-warn-inline">{tSession("session.send_online_only")}</span>}
        </div>
      </section>

      {sendOpen && (
        <ReviewSendDialog
          session={session}
          sessions={sessions}
          count={selectedNotes.length}
          targetSessionId={targetSessionId}
          onTarget={setTargetSessionId}
          preview={sendPreview}
          error={sendError}
          busy={sendBusy}
          onClose={() => setSendOpen(false)}
          onSend={() => void send()}
        />
      )}
      {editNote && (
        <PromptDialog
          open
          onClose={() => setEditNote(null)}
          onSubmit={(text) => {
            const target = editNote;
            setEditNote(null);
            if (target) updateNote(target.id, text);
          }}
          title={tSession("session.edit_note")}
          value={editNote.text}
        />
      )}
    </div>
  );
}

