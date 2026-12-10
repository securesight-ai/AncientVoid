/**
 * EPIC-P106 T106.75 — Composition-Bindung für `graph`: die Pfadprüfung kommt aus
 * workspace (T106.41), das Feature kennt nur ihren Hafen.
 */
import { createGraphFeature, type GraphFeature, type GraphPorts } from "../features/graph/index.ts";
import { workspaceProjects } from "./workspace.ts";

export function wireGraph(ports: GraphPorts = { isPathAllowed: workspaceProjects().isProjectPathAllowed }): GraphFeature {
  return createGraphFeature(ports);
}
