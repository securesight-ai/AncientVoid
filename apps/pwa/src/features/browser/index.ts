import type { BrowserClient, BrowserHubStatus, BrowserShell, OpenContentRef, PopoutResult, PopoutTarget } from "./application/ports.ts";
import { resetBrowser, wireBrowser } from "./application/frame.ts";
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
}

export function createBrowserFeature(deps: BrowserFeatureDeps): BrowserFeature {
  resetBrowser();
  wireBrowser({
    api: deps.api,
    shell: deps.shell,
    openContent: deps.openContent,
    openPopout: deps.openPopout,
    getHubStatus: deps.getHubStatus,
    subscribeHubStatus: deps.subscribeHubStatus,
  });
  return { BrowserLayer, BrowserPanel };
}
