import type { SearchApiPort, SearchShell } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { SearchFrame } from "./application/frame.ts";
import { SearchFrameContext } from "./application/frame-context.ts";
import { SearchPane } from "./presentation/SearchPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface SearchFeatureDeps {
  api: SearchApiPort;
  shell: SearchShell;
}

export interface SearchFeature {
  SearchPane: typeof SearchPane;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: SearchFrame;
}

export function createSearchFeature(deps: SearchFeatureDeps): SearchFeature {
  const frame: SearchFrame = { api: deps.api, shell: deps.shell };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(SearchFrameContext.Provider, { value: frame }, children) as VNode;
  return { SearchPane, Provider, frame };
}
