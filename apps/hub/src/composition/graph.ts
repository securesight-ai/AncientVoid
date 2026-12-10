/**
 * EPIC-P106 T106.75 / T106.71-Nachzug — Composition-Bindung für `graph`:
 * Pfadprüfung aus workspace (T106.41), `GraphIo` aus infrastructure (node:*).
 * Das Feature kennt nur die Häfen.
 */
import { createGraphFeature, type GraphFeature, type GraphPorts } from "../features/graph/index.ts";
import { createNodeGraphIo } from "../features/graph/infrastructure/node-io.ts";
import { workspaceProjects } from "./workspace.ts";

export function wireGraph(ports?: Partial<GraphPorts>): GraphFeature {
  return createGraphFeature({
    isPathAllowed: ports?.isPathAllowed ?? workspaceProjects().isProjectPathAllowed,
    io: ports?.io ?? createNodeGraphIo(),
  });
}
