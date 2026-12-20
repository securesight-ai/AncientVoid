import type { SkillSuggestionsView } from "@ancientvoid/contracts";
import type { ShownMemory } from "../domain/suggestions.ts";

/** Port: die zwei Wege des Hub aus T114.8 — Liste je Projekt, Ablehnen. */
export interface SkillSuggestionsClient {
  list(project: string): Promise<SkillSuggestionsView>;
  dismiss(project: string, id: string): Promise<{ dismissed: boolean }>;
}

/** Port: „Neue Session“ mit vorbereitetem Auftrag öffnen. Der Start bleibt der Klick des Menschen. */
export interface SkillSuggestionsShell {
  openOrder(project: string, prompt: string): void;
}

/** Port: was dieses Gerät je Projekt gezeigt hat. */
export interface ShownStore {
  read(): ShownMemory;
  write(memory: ShownMemory): void;
}
