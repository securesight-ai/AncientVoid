import type { EvaluationClient, EvaluationShell } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { EvaluationFrame } from "./application/frame.ts";
import { EvaluationFrameContext } from "./application/frame-context.ts";
import { EvaluationPage } from "./presentation/EvaluationPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface EvaluationFeatureDeps {
  api: EvaluationClient;
  shell: EvaluationShell;
}

export interface EvaluationFeature {
  EvaluationPage: typeof EvaluationPage;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: EvaluationFrame;
}

export function createEvaluationFeature(deps: EvaluationFeatureDeps): EvaluationFeature {
  const frame: EvaluationFrame = { api: deps.api, shell: deps.shell };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(EvaluationFrameContext.Provider, { value: frame }, children) as VNode;
  return { EvaluationPage, Provider, frame };
}
