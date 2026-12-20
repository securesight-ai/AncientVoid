/** AC-P36-5: offline geparkte Review-Mutationen — lokal mit Zeitstempel, bis sie ankommen. */
import { useCallback, useEffect, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import type { ReviewOutboxEntry, SessionAwareApi } from "../application/ports.ts";
import { newInputId } from "../../../shared/session/device.ts";
import { useSessionFrame } from "../application/frame-context.ts";


export function useReviewOutbox({ api, sessionId, refresh, setError }: { api: SessionAwareApi; sessionId: string; refresh: () => Promise<void>; setError: (message: string) => void }) {
  const sessionFrame = useSessionFrame();
  const [outbox, setOutbox] = useState<ReviewOutboxEntry[]>(() => sessionFrame.device.readReviewOutbox(sessionId));

  /** Offline-geparkte Mutationen nachziehen — mit Zeitstempel sichtbar. */
  const flushOutbox = useCallback(async () => {
    if (!navigator.onLine) return;
    const entries = sessionFrame.device.readReviewOutbox(sessionId);
    const remaining: ReviewOutboxEntry[] = [];
    for (const entry of entries) {
      try {
        if (entry.kind === "create" && entry.body) await api.createReviewNote(sessionId, entry.body);
        else if (entry.kind === "update" && entry.noteId && entry.text !== undefined) await api.updateReviewNote(sessionId, entry.noteId, entry.text);
        else if (entry.kind === "delete" && entry.noteId) await api.deleteReviewNote(sessionId, entry.noteId);
        else if (entry.kind === "status" && entry.noteId && entry.status) await api.setReviewNoteStatus(sessionId, entry.noteId, entry.status);
      } catch {
        remaining.push(entry); // nächster Versuch, Eintrag bleibt sichtbar
      }
    }
    sessionFrame.device.writeReviewOutbox(sessionId, remaining);
    setOutbox(remaining);
    if (entries.length !== remaining.length) void refresh();
  }, [api, refresh, sessionId]);

  useEffect(() => {
    void flushOutbox();
    const onOnline = () => void flushOutbox();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flushOutbox]);

  const enqueue = (entry: Omit<ReviewOutboxEntry, "id" | "queuedAt">): void => {
    const full: ReviewOutboxEntry = { ...entry, id: newInputId(), queuedAt: new Date().toISOString() };
    const next = [...sessionFrame.device.readReviewOutbox(sessionId), full];
    sessionFrame.device.writeReviewOutbox(sessionId, next);
    setOutbox(next);
  };

  const mutate = async (run: () => Promise<unknown>, fallback: Omit<ReviewOutboxEntry, "id" | "queuedAt">): Promise<void> => {
    try {
      await run();
      await refresh();
    } catch (err) {
      if (err instanceof TypeError || !navigator.onLine) {
        // Netzwerkfehler/Offline: Entwurf bleibt lokal mit Zeitstempel (AC-P36-5)
        enqueue(fallback);
      } else {
        setError(err instanceof Error ? err.message : t("notifications.action_failed"));
      }
    }
  };

  return { outbox, mutate };
}
