/**
 * EPIC-P132 — Composition-Bindung für das Projektgedächtnis (ADR-0187): die Orte kommen aus derselben Learning-Loop, die sie
 * dem Agenten nennt, die Dateien aus dem Dateisystem.
 */
import { createProjectMemoryFeature, type ProjectMemoryFeature } from "../features/project-memory/index.ts";
import { memoryFiles } from "../features/project-memory/infrastructure/files.ts";
import { createLearningLoop } from "./learning-loop.ts";

export function wireProjectMemory(warn: (msg: string, fields: Record<string, unknown>) => void): ProjectMemoryFeature {
  const loop = createLearningLoop(warn);
  return createProjectMemoryFeature({ places: (project) => loop(project).places ?? null, files: memoryFiles, now: () => new Date().toISOString() });
}
