import { resetGraph, wireGraph, type GraphFrame } from "./application/frame.ts";
import { loadGalaxyView, saveGalaxyView } from "./infrastructure/view-store.ts";
import { GraphPane } from "./presentation/GraphPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface GraphFeatureDeps {
  apiFor: GraphFrame["apiFor"];
  motionAllowed: GraphFrame["motionAllowed"];
}

export interface GraphFeature {
  GraphPane: typeof GraphPane;
}

export function createGraphFeature(deps: GraphFeatureDeps): GraphFeature {
  resetGraph();
  wireGraph({ apiFor: deps.apiFor, motionAllowed: deps.motionAllowed, views: { load: loadGalaxyView, save: saveGalaxyView } });
  return { GraphPane };
}
