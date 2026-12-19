import type { ForgeApiPort, ForgeShell } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { ForgeFrame } from "./application/frame.ts";
import { ForgeFrameContext } from "./application/frame-context.ts";
import { ForgePanel } from "./presentation/ForgePanel.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ForgeFeatureDeps {
  api: ForgeApiPort;
  shell: ForgeShell;
}

export interface ForgeFeature {
  ForgePanel: typeof ForgePanel;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: ForgeFrame;
}

export function createForgeFeature(deps: ForgeFeatureDeps): ForgeFeature {
  const frame: ForgeFrame = {
    api: deps.api,
    shell: deps.shell,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(ForgeFrameContext.Provider, { value: frame }, children) as VNode;
  return { ForgePanel, Provider, frame };
}
