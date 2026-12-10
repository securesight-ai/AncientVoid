/**
 * EPIC-P106 T106.5 — Composition-Bindung für git-graph (ADR-0146).
 * Hier und nur hier kennt der Port `GitGraphApi` seine Implementierung (den Git-Zugriff).
 * Pfadprüfung aus workspace (T106.41).
 */
import type { GitGraphFeature } from "../features/git-graph/index.ts";
import { createGitGraphFeature } from "../features/git-graph/index.ts";
import { buildGitGraph } from "../features/git-graph/infrastructure/build.ts";
import { workspaceProjects } from "./workspace.ts";

/** Composition Root: bindet den Port an buildGitGraph und die Pfadprüfung. */
export function wireGitGraph(): GitGraphFeature {
  return createGitGraphFeature({
    api: { build: buildGitGraph },
    isProjectPathAllowed: workspaceProjects().isProjectPathAllowed,
  });
}
