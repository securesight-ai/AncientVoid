import { h, type ComponentChildren, type VNode } from "preact";
import type { TerminalFrame } from "./application/frame.ts";
import { TerminalFrameContext } from "./application/frame-context.ts";
import { TerminalPage } from "./presentation/TerminalEntry.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface TerminalFeatureDeps {
  api: TerminalFrame["api"];
  last: TerminalFrame["last"];
  clipboard: TerminalFrame["clipboard"];
  openFiles: TerminalFrame["openFiles"];
}

export interface TerminalFeature {
  TerminalPage: typeof TerminalPage;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: TerminalFrame;
}

export function createTerminalFeature(deps: TerminalFeatureDeps): TerminalFeature {
  const frame: TerminalFrame = { api: deps.api, last: deps.last, clipboard: deps.clipboard, openFiles: deps.openFiles };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(TerminalFrameContext.Provider, { value: frame }, children) as VNode;
  return { TerminalPage, Provider, frame };
}
