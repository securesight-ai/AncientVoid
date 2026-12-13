import type { ComponentChild } from "preact";
import type { ReleaseNotesClient } from "./application/ports.ts";
import { resetReleaseNotes, wireReleaseNotes } from "./application/frame.ts";
import { ReleaseNotesPage } from "./presentation/ReleaseNotesPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ReleaseNotesFeatureDeps {
  api: ReleaseNotesClient;
  renderMarkdown: (props: { text: string; class?: string }) => ComponentChild;
}

export interface ReleaseNotesFeature {
  ReleaseNotesPage: typeof ReleaseNotesPage;
}

export function createReleaseNotesFeature(deps: ReleaseNotesFeatureDeps): ReleaseNotesFeature {
  resetReleaseNotes();
  wireReleaseNotes({ api: deps.api, renderMarkdown: deps.renderMarkdown });
  return { ReleaseNotesPage };
}
