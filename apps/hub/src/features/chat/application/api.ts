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
export interface ChatStartupMetric {
  adapter: string;
  engine: string;
  model: string;
  turns: number;
  medianMs: number;
  lastAt: number;
}

export interface ChatStartupView {
  groups: ChatStartupMetric[];
  errors: string[];
  configured: number;
}

export interface ChatFeature {
  /** Die fertige Lese-Ansicht für `GET /api/chat/profile`. */
  profile(): ChatProfileView;
  /** Gemessene Startdauern pro Modell und Engine; ohne Quelle bleibt die Ansicht leer. */
  startups(): ChatStartupView;
}

export type { ChatAdapterInfo, ChatConfig } from "../domain/profile.ts";
