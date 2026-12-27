import type { ChatProfileView } from "@ancientvoid/contracts";

/**
 * Chat-Fassade WP1 — Ports und Verträge der Feature-Tür.
 *
 * Das Feature verwaltet keine Sessions, liest keine Events und kennt keine Anhänge. Es
 * beantwortet genau eine Frage: Was gibt es auf diesem Hub an Chat, und was kann der
 * Adapter? Die Antwort entsteht beim Start (Composition) und ändert sich im Betrieb nicht.
 *
 * Die Eingangsdaten der Prüfung (`ChatConfig`, `ChatAdapterInfo`, `ChatCheckInput`) gehören
 * ins domain und werden von dort weitergereicht — domain importiert nie application.
 */
export interface ChatFeature {
  /** Die fertige Lese-Ansicht für `GET /api/chat/profile`. */
  profile(): ChatProfileView;
}

export type { ChatAdapterInfo, ChatCheckInput, ChatConfig } from "../domain/profile.ts";
