import { resetGitGraph, wireGitGraph, type GitGraphFrame } from "./application/frame.ts";
import { GitGraphPane } from "./presentation/GitGraphPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface GitGraphFeatureDeps {
  apiFor: GitGraphFrame["apiFor"];
  openFiles: GitGraphFrame["openFiles"];
}

export interface GitGraphFeature {
  GitGraphPane: typeof GitGraphPane;
}

export function createGitGraphFeature(deps: GitGraphFeatureDeps): GitGraphFeature {
  resetGitGraph();
  wireGitGraph({ apiFor: deps.apiFor, openFiles: deps.openFiles });
  return { GitGraphPane };
}
