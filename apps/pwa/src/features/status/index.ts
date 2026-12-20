import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { StatusClient } from "./application/ports.ts";
import type { StatusFrame } from "./application/frame.ts";
import { StatusFrameContext } from "./application/frame-context.ts";
import { StatusPage } from "./presentation/StatusPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface StatusFeatureDeps {
  api: StatusClient;
}

export interface StatusFeature {
  StatusPage: typeof StatusPage;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: StatusFrame;
}

export function createStatusFeature(deps: StatusFeatureDeps): StatusFeature {
  const frame: StatusFrame = { api: deps.api };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(StatusFrameContext.Provider, { value: frame }, children) as VNode;
  return { StatusPage, Provider, frame };
}
