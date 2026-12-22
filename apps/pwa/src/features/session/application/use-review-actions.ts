import { useMemo } from "preact/hooks";
import type { CreateReviewNoteBody, ReviewNoteStatus } from "../domain/diff-dto.ts";
import type { SessionAwareApi } from "./ports.ts";

/** Die Aufrufe der Review-Notizen einer Sitzung (EPIC-P36) — die Ansicht ruft nur diese, nie den Client. */
export function reviewActions(api: SessionAwareApi, sessionId: string) {
  return {
    list: () => api.sessionReviews(sessionId),
    create: (body: CreateReviewNoteBody) => api.createReviewNote(sessionId, body),
    update: (noteId: string, text: string) => api.updateReviewNote(sessionId, noteId, text),
    remove: (noteId: string) => api.deleteReviewNote(sessionId, noteId),
    setStatus: (noteId: string, status: ReviewNoteStatus) => api.setReviewNoteStatus(sessionId, noteId, status),
    /** Vorschau des Sammelversands samt der Sitzungen, an die er gehen kann. */
    previewSend: (noteIds: string[]) => Promise.all([api.previewReviewFeedback(sessionId, noteIds), api.sessions()]),
    send: (body: { noteIds: string[]; targetSessionId?: string; operationId: string }) => api.sendReviewFeedback(sessionId, body),
  };
}

export type ReviewActions = ReturnType<typeof reviewActions>;

export function useReviewActions(api: SessionAwareApi, sessionId: string): ReviewActions {
  return useMemo(() => reviewActions(api, sessionId), [api, sessionId]);
}
