import type { CodeApiPort, CodeShell, OpenContentRef } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { CodeFrame } from "./application/frame.ts";
import { CodeFrameContext } from "./application/frame-context.ts";
import { CodePane } from "./presentation/CodePane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface CodeFeatureDeps {
  api: CodeApiPort;
  shell: CodeShell;
  openContent: (ref: OpenContentRef) => boolean;
}

export interface CodeFeature {
  CodePane: typeof CodePane;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: CodeFrame;
}

export function createCodeFeature(deps: CodeFeatureDeps): CodeFeature {
  const frame: CodeFrame = {
    api: deps.api,
    shell: deps.shell,
    openContent: deps.openContent,
    autoOpenedRuns: new Set(),
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(CodeFrameContext.Provider, { value: frame }, children) as VNode;
  return { CodePane, Provider, frame };
}
