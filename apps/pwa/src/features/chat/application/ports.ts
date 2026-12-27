import type { ChatProfileView } from "@ancientvoid/contracts";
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
