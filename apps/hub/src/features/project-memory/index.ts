/**
 * EPIC-P132 — Feature `project-memory` (ADR-0187): wo die Lernorte eines Projekts liegen und was in ihnen steht. D4: genau ein
 * Parameter, Felder Pflicht. Die Orte selbst legt `composition/learning-loop.ts` an; dieses Feature liest nur.
 */
import type { FastifyInstance } from "fastify";
import type { LearningPlaces, ProjectMemoryView } from "@ancientvoid/contracts";
import type { MemoryFiles } from "./application/ports.ts";
import { readProjectMemory } from "./application/read-memory.ts";
import { registerProjectMemoryRoutes, type ProjectMemoryRouteDeps } from "./presentation/project-memory.routes.ts";


export interface ProjectMemoryDeps {
  /** Die Orte, die die Learning-Loop dem Agenten nennt (ADR-0187); `null`, wenn sie nicht bestimmbar sind. */
  places: (project: string) => LearningPlaces | null;
  files: MemoryFiles;
  now: () => string;
}

export interface ProjectMemoryFeature {
  read(project: string): Promise<ProjectMemoryView | null>;
  registerRoutes(app: FastifyInstance, ctx: ProjectMemoryRouteDeps): void;
}

export function createProjectMemoryFeature(deps: ProjectMemoryDeps): ProjectMemoryFeature {
  const { places, files, now } = deps;
  const read = (project: string): Promise<ProjectMemoryView | null> => readProjectMemory({ places, files, now }, project);
  return {
    read,
    registerRoutes(app, ctx) {
      registerProjectMemoryRoutes(app, ctx, read);
    },
  };
}
