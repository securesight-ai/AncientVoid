import type { ComponentChild } from "preact";
import type { ReleaseNotesClient } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { ReleaseNotesFrame } from "./application/frame.ts";
import { ReleaseNotesFrameContext } from "./application/frame-context.ts";
import { ReleaseNotesPage } from "./presentation/ReleaseNotesPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ReleaseNotesFeatureDeps {
  api: ReleaseNotesClient;
  renderMarkdown: (props: { text: string; class?: string }) => ComponentChild;
}

export interface ReleaseNotesFeature {
  ReleaseNotesPage: typeof ReleaseNotesPage;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: ReleaseNotesFrame;
}

export function createReleaseNotesFeature(deps: ReleaseNotesFeatureDeps): ReleaseNotesFeature {
  const frame: ReleaseNotesFrame = { api: deps.api, renderMarkdown: deps.renderMarkdown };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(ReleaseNotesFrameContext.Provider, { value: frame }, children) as VNode;
  return { ReleaseNotesPage, Provider, frame };
}
