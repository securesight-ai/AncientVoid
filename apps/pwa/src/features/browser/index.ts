import type { BrowserClient, BrowserHubStatus, BrowserShell, OpenContentRef, PopoutResult, PopoutTarget } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { BrowserFrame } from "./application/frame.ts";
import { BrowserFrameContext } from "./presentation/frame-context.ts";
import { BrowserLayer } from "./presentation/BrowserLayer.tsx";
import { BrowserPanel } from "./presentation/BrowserPanel.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface BrowserFeatureDeps {
  api: BrowserClient;
  shell: BrowserShell;
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  getHubStatus: () => BrowserHubStatus;
  subscribeHubStatus: (fn: () => void) => () => void;
}

export interface BrowserFeature {
  BrowserLayer: typeof BrowserLayer;
  BrowserPanel: typeof BrowserPanel;
  /** Setzt den Frame dieser App-Instanz für alle Browser-Komponenten darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: BrowserFrame;
}

export function createBrowserFeature(deps: BrowserFeatureDeps): BrowserFeature {
  const frame: BrowserFrame = {
    api: deps.api,
    shell: deps.shell,
    openContent: deps.openContent,
    openPopout: deps.openPopout,
    getHubStatus: deps.getHubStatus,
    subscribeHubStatus: deps.subscribeHubStatus,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(BrowserFrameContext.Provider, { value: frame }, children) as VNode;
  return { BrowserLayer, BrowserPanel, Provider, frame };
}
