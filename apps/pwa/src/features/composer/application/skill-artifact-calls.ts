import type { PromptRecommendation } from "@ancientvoid/contracts";
import type { ComposerClient } from "./ports.ts";

/** Die Hub-Aufrufe der Empfehlungskarte (EPIC-P68 T68.6): Datei lesen, Anpassung vorschlagen, speichern.
 * Die Karte hält den Zustand; sie ruft den Client nicht selbst. */
export function skillArtifactCalls(api: ComposerClient, project: string) {
  return {
    load: (kind: PromptRecommendation["kind"], name: string) => api.skillArtifact(project, kind, name),
    revise: (kind: PromptRecommendation["kind"], name: string, prompt: string, adapter: string) =>
      api.reviseArtifact({ project, kind, name, prompt, adapter }),
    save: (kind: PromptRecommendation["kind"], name: string, draft: string, baseHash: string) =>
      api.updateArtifact({ project, kind, name, draft, baseHash }),
  };
}
