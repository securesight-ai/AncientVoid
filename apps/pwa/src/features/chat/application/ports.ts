import type { ChatProfileView } from "@ancientvoid/contracts";
import type { ChatEvent } from "../domain/transcript.ts";
import type { ChatStyle } from "../domain/start.ts";

/**
 * Chat-Fassade WP2 — Ports der Chat-Fläche.
 *
 * Die Fläche weiß nichts über HTTP, Speicher oder Routen: alles kommt von außen herein
 * (die App reicht es durch). So bleibt das Feature austauschbar und die Präsentation testbar.
 */
export interface ChatProfileClient {
  /** `null` = auf diesem Hub gibt es keinen Chat (abgeschaltet, nicht erreichbar, 501). */
  profile(): Promise<ChatProfileView | null>;
}

export interface ChatDraftStore {
  read(): string;
  write(text: string): void;
}

export interface ChatStyleStore {
  get(): ChatStyle;
  set(style: ChatStyle): void;
}

/**
 * WP3 — die Sitzungssicht und die Zugänge, die der Chat braucht. Alles bestehende
 * Hub-Verträge: Sitzungsliste, Sitzung, Ereignisfenster, Blob, Anlegen, Steuern, Stopp.
 */
export interface ChatSessionView {
  id: string;
  title: string | null;
  status: string;
  project: string;
  adapter: string | null;
  model: string | null;
  updatedAt: string;
  lastSeq: number;
}

/** Die Antwort des Hubs auf Steuern/Anlegen — `ok:false` mit Grund, nie eine erfundene Antwort. */
export interface ChatAck {
  ok: boolean;
  detail?: string;
  /** Der HTTP-Status, falls die Oberfläche darauf reagieren muss (428, 409 …). */
  status?: number;
}

export interface ChatCreateInput {
  /** Adapter und Projekt kommen aus dem Hub-Profil — die Fläche wählt nichts aus. */
  adapter: string;
  project: string;
  prompt: string;
  attachmentIds: readonly string[];
  model: string | null;
}

export interface ChatSteerInput {
  text?: string;
  attachmentIds?: readonly string[];
  /** `true` = einreihen, weil noch ein Zug läuft. */
  queue?: boolean;
}
export interface ChatApi {
  sessions(): Promise<ChatSessionView[]>;
  session(id: string): Promise<ChatSessionView | null>;
  /** Ereignisfenster ab `afterSeq` (aufwärts). */
  events(id: string, afterSeq: number, limit: number): Promise<ChatEvent[]>;
  /** K5: der volle Text einer ausgelagerten Antwort. */
  blob(id: string, hash: string): Promise<string | null>;
  create(input: ChatCreateInput): Promise<ChatSessionView | ChatAck>;
  steer(id: string, input: ChatSteerInput): Promise<ChatAck>;
  stop(id: string): Promise<ChatAck>;
}

/** Die lebende Leitung einer Sitzung; `close` macht sie zu, ohne den Hub zu verlassen. */
export interface ChatTailPort {
  open(
    sessionId: string,
    handlers: {
      onEvents(events: ChatEvent[]): void;
      onState?(state: "connecting" | "live" | "reconnecting" | "closed"): void;
    },
  ): () => void;
}


/**
 * WP4 — die Optik-Ports der Chat-Schublade. Dieselben Werte wie in der klassischen
 * Oberfläche (`app/appearance.ts`, `app/theme.ts`): eine Änderung gilt in beiden Flächen.
 * Die Struktur ist bewusst flach und sprachneutral; die Verdrahtung der App reicht sie durch.
 */
export interface ChatAppearanceView {
  accentDark: string | null;
  accentLight: string | null;
  fontUi: string;
  fontScale: number;
}

export type ChatThemeChoice = "auto" | "light" | "dark";

export interface ChatAppearancePort {
  get(): ChatAppearanceView;
  set(patch: Partial<ChatAppearanceView>): void;
  subscribe(listener: (next: ChatAppearanceView) => void): () => void;
  theme(): ChatThemeChoice;
  setTheme(choice: ChatThemeChoice): void;
}

/**
 * WP4 — der Anhang-Port. Er nutzt die **bestehende** Hub-Route `POST /api/attachments` und
 * liefert die Id, die mit der Frage an `create`/`steer` geht. Ein Fehler kommt als ehrlicher
 * Grund zurück, nie als verschluckte Datei.
 */
export interface ChatAttachmentRef {
  id: string;
  name: string;
  mimeType: string;
  bytes: number;
}

export type ChatUploadOutcome =
  | { ok: true; ref: ChatAttachmentRef }
  | { ok: false; reason: "empty" | "too_big" | "failed" };

export interface ChatAttachmentPort {
  upload(file: File): Promise<ChatUploadOutcome>;
}
