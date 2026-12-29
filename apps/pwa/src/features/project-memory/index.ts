/**
 * EPIC-P132 — Feature `project-memory` (ADR-0187): die Zeile auf der Projektkarte und die Seite, die sie öffnet. Liest nur;
 * geschrieben wird in den Lernorten von den Agenten.
 */
import { h, type ComponentChildren, type VNode } from "preact";
import type { ProjectMemoryFrame } from "./application/frame.ts";
import { ProjectMemoryFrameContext } from "./application/frame-context.ts";
import type { ProjectMemoryClient, ProjectMemoryStore } from "./application/ports.ts";
import { ProjectMemoryLine } from "./presentation/ProjectMemoryLine.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ProjectMemoryFeatureDeps {
  api: ProjectMemoryClient;
  store: ProjectMemoryStore;
}

export interface ProjectMemoryFeature {
  ProjectMemoryLine: typeof ProjectMemoryLine;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: ProjectMemoryFrame;
}

export function createProjectMemoryFeature(deps: ProjectMemoryFeatureDeps): ProjectMemoryFeature {
  const frame: ProjectMemoryFrame = { api: deps.api, store: deps.store };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(ProjectMemoryFrameContext.Provider, { value: frame }, children) as VNode;
  return { ProjectMemoryLine, Provider, frame };
}
