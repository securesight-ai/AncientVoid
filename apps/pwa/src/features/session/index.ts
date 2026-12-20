import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { SessionFrame } from "./application/frame.ts";
import { SessionFrameContext } from "./application/frame-context.ts";
import { createCodeSearchBus } from "./application/code-search-request.ts";
import { createStatusNotes } from "./application/status-notes.ts";

/** D4: genau ein Parameter, alle Felder Pflicht (Bus und Notizen baut das Feature selbst). */
export interface SessionFeatureDeps extends Omit<SessionFrame, "codeSearch" | "statusNotes"> {}

export interface SessionFeature {
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: SessionFrame;
  /** Bittet die offene Session-Ansicht, ihre Code-Suche zu öffnen. */
  requestCodeSearch: () => void;
  statusNotes: SessionFrame["statusNotes"];
}

export function createSessionFeature(deps: SessionFeatureDeps): SessionFeature {
  const frame: SessionFrame = { ...deps, codeSearch: createCodeSearchBus(), statusNotes: createStatusNotes(deps.device) };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(SessionFrameContext.Provider, { value: frame }, children) as VNode;
  return { Provider, frame, requestCodeSearch: frame.codeSearch.request, statusNotes: frame.statusNotes };
}
