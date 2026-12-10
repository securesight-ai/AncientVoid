/**
 * EPIC-P106 T106.11 — Composition-Bindung für release-notes (ADR-0146): Git-Leser aus der
 * Infrastruktur, Ziele aus Sessions und der Projektpfad-Prüfung (workspace, T106.41).
 */
import { createReleaseNotesFeature, type ReleaseNotesFeature } from "../features/release-notes/index.ts";
import { buildReleaseNotes, buildReleaseNotesDetail } from "../features/release-notes/infrastructure/git-release-notes.ts";
import { workspaceProjects } from "./workspace.ts";

interface SessionLookup {
  get(sessionId: string): unknown;
  workdirOf(sessionId: string): string | undefined;
}

/** Composition Root: bindet Leser und Ziele. */
export function wireReleaseNotes(input: { sessions: SessionLookup; projectRoots: readonly string[] }): ReleaseNotesFeature {
  const { isProjectPathAllowed } = workspaceProjects();
  return createReleaseNotesFeature({
    reader: { list: buildReleaseNotes, detail: buildReleaseNotesDetail },
    targets: {
      workdirOfSession: (id) => (input.sessions.get(id) ? input.sessions.workdirOf(id) : undefined),
      isProjectAllowed: (projectPath) => isProjectPathAllowed(projectPath, input.projectRoots),
    },
  });
}
