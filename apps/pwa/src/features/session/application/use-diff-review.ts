import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { newInputId } from "../../../shared/session/device.ts";
import type { CreateReviewNoteBody, ReviewNoteStatus, ReviewNoteView, SessionDiffResult } from "../domain/diff-dto.ts";
import type { SessionRecord } from "../domain/session-dto.ts";
import { tSession } from "../i18n.ts";
import { useReviewOutbox } from "./use-review-outbox.ts";
import { useSessionApi } from "./use-session-api.ts";

/**
 * EPIC-P36 / ADR-0055: die Review-Notizen einer Sitzung — Laden (neu, sobald sich der Diff ändert, damit die
 * Anker gegen den neuen Stand bewertet werden), Mutationen über die Offline-Outbox (sichtbarer Zeitstempel)
 * und der Sammelversand über die Steer-Pipeline (Operations-ID gegen Doppelversand).
 */
export function useDiffReview(sessionId: string, diff: SessionDiffResult | null) {
  const api = useSessionApi();
  const [notes, setNotes] = useState<ReviewNoteView[]>([]);
  const [skippedLines, setSkippedLines] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sendOpen, setSendOpen] = useState(false);
  const [sendPreview, setSendPreview] = useState<string | null>(null);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [operationId] = useState(() => newInputId());
  const [targetSessionId, setTargetSessionId] = useState<string>(sessionId);
  const [sessions, setSessions] = useState<SessionRecord[] | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await api.sessionReviews(sessionId);
      setNotes(res.items);
      setSkippedLines(res.journalSkippedLines ?? 0);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : tSession("session.notes_unreachable"));
    }
  }, [api, sessionId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Ändert sich der Diff (Tab-Wechsel/Neuladen), werden die Anker aller Notizen neu bewertet — veraltete bleiben sichtbar. */
  useEffect(() => {
    if (diff !== null) void refresh();
  }, [diff, refresh]);

  const { outbox, mutate } = useReviewOutbox({ api, sessionId, refresh, setError });

  const noteCount = useCallback((path: string) => notes.filter((n) => n.anchor.path === path).length, [notes]);
  const sendable = useMemo(() => notes.filter((n) => n.status === "draft" && n.anchorState !== "stale"), [notes]);
  const selectedNotes = useMemo(() => sendable.filter((n) => selected.has(n.id)), [sendable, selected]);

  const createNote = (body: CreateReviewNoteBody): void => void mutate(() => api.createReviewNote(sessionId, body), { kind: "create", body });
  const updateNote = (noteId: string, text: string): void => void mutate(() => api.updateReviewNote(sessionId, noteId, text), { kind: "update", noteId, text });
  const removeNote = (noteId: string): void => void mutate(() => api.deleteReviewNote(sessionId, noteId), { kind: "delete", noteId });
  const setNoteStatus = (noteId: string, status: ReviewNoteStatus): void =>
    void mutate(() => api.setReviewNoteStatus(sessionId, noteId, status), { kind: "status", noteId, status });

  /** Die Vorschau des Sammelversands samt der Sitzungen, an die er gehen kann. */
  const openSend = async (): Promise<void> => {
    setSendOpen(true);
    setSendError(null);
    setSendPreview(null);
    try {
      const [preview, list] = await Promise.all([api.previewReviewFeedback(sessionId, [...selected]), api.sessions()]);
      setSendPreview(preview.prompt);
      setSessions(list);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : tSession("session.preview_failed"));
    }
  };

  const send = async (): Promise<void> => {
    if (!navigator.onLine) {
      setSendError(tSession("session.offline_send_later"));
      return;
    }
    setSendBusy(true);
    setSendError(null);
    try {
      const res = await api.sendReviewFeedback(sessionId, {
        noteIds: [...selected],
        targetSessionId: targetSessionId === sessionId ? undefined : targetSessionId,
        operationId,
      });
      if (res.ok) {
        setSendOpen(false);
        setSelected(new Set());
        await refresh();
      } else {
        // Ursache sichtbar; dieselbe Operations-ID macht Retry sicher (AC-P36-2/5)
        setSendError(res.detail ?? tSession("session.send_rejected"));
        await refresh();
      }
    } catch {
      setSendError(tSession("session.delivery_unclear"));
    } finally {
      setSendBusy(false);
    }
  };

  return {
    notes, skippedLines, error, outbox, noteCount, sendable, selectedNotes, selected, setSelected,
    createNote, updateNote, removeNote, setNoteStatus,
    sendOpen, setSendOpen, sendPreview, sendBusy, sendError, sessions, targetSessionId, setTargetSessionId, openSend, send,
  };
}
