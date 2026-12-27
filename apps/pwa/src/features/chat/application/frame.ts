import type { ChatConversation } from "./conversation.ts";
import type { ChatAppearancePort, ChatAttachmentPort, ChatDraftStore, ChatProfileClient, ChatStyleStore } from "./ports.ts";

/**
 * Chat-Fassade — der Frame je App-Instanz (PWA-Konvention T112.126): was die Fläche braucht,
 * kommt von der Verdrahtung der App, nie aus einem Modul-Speicher.
 */
export interface ChatFrame {
  profile: ChatProfileClient;
  draft: ChatDraftStore;
  style: ChatStyleStore;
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
}
