import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { TeamClient } from "./application/ports.ts";
import type { TeamFrame } from "./application/frame.ts";
import { TeamFrameContext } from "./application/frame-context.ts";
import { TeamPairingSettings } from "./presentation/TeamPairingSettings.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface TeamFeatureDeps {
  api: TeamClient;
}

export interface TeamFeature {
  TeamPairingSettings: typeof TeamPairingSettings;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: TeamFrame;
}

export function createTeamFeature(deps: TeamFeatureDeps): TeamFeature {
  const frame: TeamFrame = { api: deps.api };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(TeamFrameContext.Provider, { value: frame }, children) as VNode;
  return { TeamPairingSettings, Provider, frame };
}
