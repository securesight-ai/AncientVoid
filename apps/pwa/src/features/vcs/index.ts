import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { VcsClient, VcsHashes } from "./application/ports.ts";
import type { VcsFrame } from "./application/frame.ts";
import { VcsFrameContext } from "./application/frame-context.ts";
import { VcsRail } from "./presentation/VcsRail.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface VcsFeatureDeps {
  api: VcsClient;
  hashes: VcsHashes;
}

export interface VcsFeature {
  VcsRail: typeof VcsRail;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: VcsFrame;
}

export function createVcsFeature(deps: VcsFeatureDeps): VcsFeature {
  const frame: VcsFrame = { api: deps.api, hashes: deps.hashes };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(VcsFrameContext.Provider, { value: frame }, children) as VNode;
  return { VcsRail, Provider, frame };
}
