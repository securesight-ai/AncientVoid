/** P112 T112.126 — injizierte Ports für die Skill-Vorschläge (je App-Instanz, kein Modulzustand). */
import type { ShownStore, SkillSuggestionsClient, SkillSuggestionsShell } from "./ports.ts";

export type SkillSuggestionsFrame = {
  api: SkillSuggestionsClient;
  shell: SkillSuggestionsShell;
  shown: ShownStore;
};
