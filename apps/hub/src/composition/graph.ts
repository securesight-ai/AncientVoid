/**
 * EPIC-P106 T106.75 — Composition-Bindung für `graph`: die Pfadprüfung kommt aus
 * `modules/workspace` (Kern), das Feature kennt nur ihren Hafen.
 */
import { isProjectPathAllowed } from "@ancientvoid/core";
import { createGraphFeature, type GraphFeature, type GraphPorts } from "../features/graph/index.ts";

export function wireGraph(ports: GraphPorts = { isPathAllowed: isProjectPathAllowed }): GraphFeature {
  return createGraphFeature(ports);
}
