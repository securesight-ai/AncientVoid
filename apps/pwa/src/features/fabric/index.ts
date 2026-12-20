import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { FabricClient } from "./application/ports.ts";
import type { FabricFrame } from "./application/frame.ts";
import { FabricFrameContext } from "./application/frame-context.ts";
import { FabricPane } from "./presentation/FabricPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface FabricFeatureDeps {
  api: FabricClient;
}

export interface FabricFeature {
  FabricPane: typeof FabricPane;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: FabricFrame;
}

export function createFabricFeature(deps: FabricFeatureDeps): FabricFeature {
  const frame: FabricFrame = { api: deps.api };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(FabricFrameContext.Provider, { value: frame }, children) as VNode;
  return { FabricPane, Provider, frame };
}
