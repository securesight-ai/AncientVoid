import type { ComponentChildren } from "preact";
import type { ApprovalRequest } from "@ancientvoid/contracts";
import type { ChatConversation } from "./conversation.ts";
import type {
  ChatAppearancePort,
  ChatAttachmentPort,
  ChatClipboardPort,
  ChatDraftStore,
  ChatHarnessPort,
  ChatProfileClient,
  ChatReadAloudPort,
  ChatSettingsStore,
  ChatSpeechPort,
  ChatStyleStore,
  ChatRuntimePort,
} from "./ports.ts";

/**
 * Chat-Fassade — der Frame je App-Instanz (PWA-Konvention T112.126): was die Fläche braucht,
 * kommt von der Verdrahtung der App, nie aus einem Modul-Speicher.
 */
/** WP4: Render-Port — die bestehende Freigabe-Karte kommt injiziert aus dem Approvals-Feature. */
export interface ChatApprovalRenderPort {
  ApprovalCard: (props: { req: ApprovalRequest; onDecided: () => void }) => ComponentChildren;
}

export interface ChatFrame {
  profile: ChatProfileClient;
  draft: ChatDraftStore;
  style: ChatStyleStore;
  settings: ChatSettingsStore;
  harness: ChatHarnessPort;
  runtime: ChatRuntimePort;
  /** Zurück in die klassische Oberfläche; die App entscheidet wohin (letzte Adresse). */
  openClassic(): void;
  /** WP3: die Unterhaltung — sie hält Sitzung, Ereignisse, Status und Verlauf. */
  conversation: ChatConversation;
  /** Eine neue Unterhaltung: dieselbe Adresse ohne Sitzungs-Id, nichts wird gelöscht. */
  newChat(): void;
  /** Die Adresse folgt der Sitzung, die gerade entstanden ist (`#/chat/<id>`). */
  showSession(sessionId: string): void;
  /** WP4: Aussehen (Akzent, Schrift, Größe, Hell/Dunkel) — gemeinsam mit der klassischen Fläche. */
  appearance: ChatAppearancePort;
  /** WP4: Datei-Anhänge für die Frage (bestehende Hub-Route). */
  attachments: ChatAttachmentPort;
  /** WP4: Mikrofon/Erkennung (Hub-STT), Vorlesen (Hub-TTS), Kopieren. */
  speech: ChatSpeechPort;
  read: ChatReadAloudPort;
  clipboard: ChatClipboardPort;
  /** WP4: Freigabekarte (Render-Port) — Chat baut keine eigene Freigabe-/Passkey-Logik. */
  approvals: ChatApprovalRenderPort;
  /**
   * Dateien und Bilder der eigenen Unterhaltung: ein genannter Pfad wird klickbar, ein Bild
   * erscheint in der Antwort. Die App reicht den bestehenden Session-Weg durch — das Chat-
   * feature baut sich keinen eigenen Datei-Zugang.
   */
  files(sessionId: string): import("../../../shared/ui/Markdown.tsx").FileLinkContext | null;
}
