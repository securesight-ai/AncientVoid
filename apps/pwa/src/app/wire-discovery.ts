/**
 * P112 T112.80 — Discovery-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Clipboard bleibt in main (shared/clipboard-copy nicht allowlisted).
 */
import { createDiscoveryFeature } from "../features/discovery/index.ts";
import { createDiscoveryHttpClient } from "../features/discovery/infrastructure/api.ts";
import { appHttp } from "../shared/session/http.ts";

const http = createDiscoveryHttpClient(appHttp);

/** Einmal aus wirePwaFrame; liefert DiscoveryPane für Overview. */
export function wireDiscoveryFeature(opts: {
  copyId: (text: string) => Promise<boolean>;
}): ReturnType<typeof createDiscoveryFeature> {
  return createDiscoveryFeature({
    api: http,
    copy: { copyId: opts.copyId },
  });
}
