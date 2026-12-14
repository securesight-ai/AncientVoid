import type { GalaxyViewStore, GraphApi } from "./ports.ts";

export interface GraphFrame {
  apiFor: (hostId: string | null) => GraphApi;
  views: GalaxyViewStore;
  /** Schalter „Bewegung“ der Einstellungen. */
  motionAllowed: () => boolean;
}

let frame: GraphFrame | null = null;

export function wireGraph(next: GraphFrame): void {
  frame = next;
}

export function resetGraph(): void {
  frame = null;
}

export function graphFrame(): GraphFrame {
  if (!frame) throw new Error("Graph-Feature ist nicht verdrahtet");
  return frame;
}
