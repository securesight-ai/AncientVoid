import { h, type ComponentChildren, type VNode } from "preact";
import type { GitGraphFrame } from "./application/frame.ts";
import { GitGraphFrameContext } from "./application/frame-context.ts";
import { GitGraphPane } from "./presentation/GitGraphPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface GitGraphFeatureDeps {
  apiFor: GitGraphFrame["apiFor"];
  openFiles: GitGraphFrame["openFiles"];
}

export interface GitGraphFeature {
  GitGraphPane: typeof GitGraphPane;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: GitGraphFrame;
}

export function createGitGraphFeature(deps: GitGraphFeatureDeps): GitGraphFeature {
  const frame: GitGraphFrame = { apiFor: deps.apiFor, openFiles: deps.openFiles };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(GitGraphFrameContext.Provider, { value: frame }, children) as VNode;
  return { GitGraphPane, Provider, frame };
}
