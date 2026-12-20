/**
 * EPIC-P114 T114.9 — Verdrahtung der Skill-Vorschläge: Karte je Projekt in der Übersicht.
 * Wie der Anleitungsknopf des Zugangshinweists: „Neue Session“ öffnet vorbefüllt, der Start
 * bleibt der Klick des Menschen.
 */
import { h, type ComponentChildren } from "preact";
import { createSkillSuggestionsHttpClient } from "../features/skill-suggestions/infrastructure/api.ts";
import { createShownStore } from "../features/skill-suggestions/infrastructure/shown-store.ts";
import { createSkillSuggestionsFeature } from "../features/skill-suggestions/index.ts";
import { preselectProject, preselectPrompt } from "../features/new-session/infrastructure/prefill.ts";
import { appHttp } from "../shared/session/http.ts";
import type { FrameUse } from "./frame-providers.ts";
import { pageHash } from "./route.ts";

/** Einmal aus wirePwaFrame; liefert den Slot für die Projektkarten der Übersicht. */
export function wireSkillSuggestions(use: FrameUse): { render: (project: { path: string }) => ComponentChildren } {
  const { SkillSuggestionCard } = use(
    createSkillSuggestionsFeature({
      api: createSkillSuggestionsHttpClient(appHttp),
      shell: {
        openOrder: (project, prompt) => {
          preselectPrompt(prompt);
          preselectProject(project);
          location.hash = pageHash("new");
        },
      },
      shown: createShownStore(),
    }),
  );
  return { render: (project) => h(SkillSuggestionCard, { project: project.path }) };
}
