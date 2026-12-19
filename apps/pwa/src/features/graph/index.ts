import { h, type ComponentChildren, type VNode } from "preact";
import type { GraphFrame } from "./application/frame.ts";
import { GraphFrameContext } from "./application/frame-context.ts";
import { loadGalaxyView, saveGalaxyView } from "./infrastructure/view-store.ts";
import { GraphPane } from "./presentation/GraphPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface GraphFeatureDeps {
  apiFor: GraphFrame["apiFor"];
  motionAllowed: GraphFrame["motionAllowed"];
}

export interface GraphFeature {
  GraphPane: typeof GraphPane;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: GraphFrame;
}

export function createGraphFeature(deps: GraphFeatureDeps): GraphFeature {
  const frame: GraphFrame = { apiFor: deps.apiFor, motionAllowed: deps.motionAllowed, views: { load: loadGalaxyView, save: saveGalaxyView } };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(GraphFrameContext.Provider, { value: frame }, children) as VNode;
  return { GraphPane, Provider, frame };
}
