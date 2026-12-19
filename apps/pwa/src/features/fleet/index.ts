import type { FleetClient } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { FleetFrame } from "./application/frame.ts";
import { FleetFrameContext } from "./application/frame-context.ts";
import { FleetSettings } from "./presentation/FleetSettings.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface FleetFeatureDeps {
  api: FleetClient;
}

export interface FleetFeature {
  FleetSettings: typeof FleetSettings;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: FleetFrame;
}

export function createFleetFeature(deps: FleetFeatureDeps): FleetFeature {
  const frame: FleetFrame = { api: deps.api };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(FleetFrameContext.Provider, { value: frame }, children) as VNode;
  return { FleetSettings, Provider, frame };
}
