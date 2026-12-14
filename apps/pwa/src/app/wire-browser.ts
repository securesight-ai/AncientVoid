/**
 * P112 T112.81 — Browser-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Layer/Quellen über session-deps (shared/layers|sources nicht allowlisted).
 */
import { createBrowserFeature } from "../features/browser/index.ts";
import { createBrowserHttpClient } from "../features/browser/infrastructure/api.ts";
import type { BrowserHubStatus, OpenContentRef, PopoutResult, PopoutTarget } from "../features/browser/application/ports.ts";
import { addSource, onLayerOpen } from "../features/session/session-deps.ts";
import { browserHash } from "./route.ts";

const http = createBrowserHttpClient();

/** Einmal aus wirePwaFrame; liefert BrowserLayer/BrowserPanel. */
export function wireBrowserFeature(opts: {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  getHubStatus: () => BrowserHubStatus;
  subscribeHubStatus: (fn: () => void) => () => void;
}): ReturnType<typeof createBrowserFeature> {
  return createBrowserFeature({
    api: http,
    shell: {
      browserHash,
      onLayerOpen: (cb) => onLayerOpen("browser", cb),
      addSource,
    },
    openContent: opts.openContent,
    openPopout: opts.openPopout,
    getHubStatus: opts.getHubStatus,
    subscribeHubStatus: opts.subscribeHubStatus,
  });
}
