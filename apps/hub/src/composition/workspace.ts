/**
 * EPIC-P106 T106.41 (PR 1/3) — Composition-Bindung für workspace (Projekte/Pfadprüfung).
 * Hier und nur hier exportiert die Fläche ihre API an andere Composition-Wurzeln.
 */
import { createWorkspaceFeature, type WorkspaceFeature, type WorkspaceProjectsApi } from "../features/workspace/index.ts";

/** Composition Root: Teil 1 ohne Ports. */
export function wireWorkspace(): WorkspaceFeature {
  return createWorkspaceFeature({ phase: "projects" });
}

/** Kurzform: gebundene Projekt-API (Pfadprüfung, Discovery, Anlegen). */
export function workspaceProjects(): WorkspaceProjectsApi {
  return wireWorkspace().api;
}
