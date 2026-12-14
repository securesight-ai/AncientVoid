import type { GraphDiagnosis, GraphReport } from "@ancientvoid/contracts";
import type { GalaxyViewState } from "../domain/view-state.ts";

export interface GraphApi {
  graph(target: string): Promise<GraphReport>;
  graphDiagnose(target: string): Promise<GraphDiagnosis>;
}

export interface GalaxyViewStore {
  load(target: string): GalaxyViewState | null;
  save(target: string, state: GalaxyViewState): void;
}
