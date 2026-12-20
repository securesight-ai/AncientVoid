/**
 * P112 T112.81 — Browser-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Layer/Quellen (shared/layers|sources nicht allowlisted).
 */
import { createBrowserFeature } from "../features/browser/index.ts";
import { createBrowserHttpClient } from "../features/browser/infrastructure/api.ts";
import type { BrowserHubStatus, OpenContentRef, PopoutResult, PopoutTarget } from "../features/browser/application/ports.ts";
import { addSource } from "./sources.ts";
import { onLayerOpen } from "./layers.ts";
import { browserHash } from "./route.ts";
import { pinCurrent } from "./windows/phone-windows-store.ts";
import { appHttp } from "../shared/session/http.ts";

const http = createBrowserHttpClient(appHttp);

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
      pinPhoneWindow: pinCurrent,
    },
    openContent: opts.openContent,
    openPopout: opts.openPopout,
    getHubStatus: opts.getHubStatus,
    subscribeHubStatus: opts.subscribeHubStatus,
  });
}
