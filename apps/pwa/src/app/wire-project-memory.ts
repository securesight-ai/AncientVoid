/**
 * EPIC-P132 — Verdrahtung des Projektgedächtnisses: Zeile je Projektkarte in der Übersicht, die Seite öffnet sie selbst.
 */
import { h, type ComponentChildren } from "preact";
import { createProjectMemoryFeature } from "../features/project-memory/index.ts";
import { createProjectMemoryHttpClient } from "../features/project-memory/infrastructure/api.ts";
import { createProjectMemoryStore } from "../features/project-memory/infrastructure/store.ts";
import { appHttp } from "../shared/session/http.ts";
import type { FrameUse } from "./frame-providers.ts";

/** Einmal aus wirePwaFrame; liefert den Slot für die Projektkarten der Übersicht. */
export function wireProjectMemory(use: FrameUse): { render: (project: { path: string }) => ComponentChildren } {
  const { ProjectMemoryLine } = use(createProjectMemoryFeature({ api: createProjectMemoryHttpClient(appHttp), store: createProjectMemoryStore() }));
  return { render: (project) => h(ProjectMemoryLine, { project: project.path }) };
}
