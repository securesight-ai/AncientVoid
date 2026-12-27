import type { ChatDraftStore, ChatProfileClient, ChatStyleStore } from "./ports.ts";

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
}
