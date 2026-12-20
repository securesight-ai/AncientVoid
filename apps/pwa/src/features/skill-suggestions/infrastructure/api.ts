/** EPIC-P114 T114.9 — HTTP der Skill-Vorschläge; die Pfade trägt der Vertrag (T114.8). */
import { skillSuggestionDismissPath, skillSuggestionsPath, type SkillSuggestionsView } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { SkillSuggestionsClient } from "../application/ports.ts";

export function createSkillSuggestionsHttpClient({ api }: Http): SkillSuggestionsClient {
  return {
    list: (project) => api<SkillSuggestionsView>(`${skillSuggestionsPath}?project=${encodeURIComponent(project)}`),
    dismiss: (project, id) =>
      api<{ dismissed: boolean }>(skillSuggestionDismissPath, { method: "POST", body: JSON.stringify({ project, id }) }),
  };
}
