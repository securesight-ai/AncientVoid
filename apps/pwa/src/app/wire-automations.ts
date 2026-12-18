/**
 * P112 T112.90 — Automations-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createAutomationsFeature } from "../features/automations/index.ts";
import { createAutomationsHttpClient } from "../features/automations/infrastructure/api.ts";
import { createAutomationCache } from "../features/automations/infrastructure/cache.ts";
import type { AutomationHost } from "../features/automations/application/ports.ts";
import { remoteHost } from "../shared/session/host.ts";
import { sessionHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";

const http = createAutomationsHttpClient(appHttp);
const cache = createAutomationCache(appHttp.token);

/** Einmal aus wirePwaFrame. */
export function wireAutomationsFeature(opts: {
  getHubStatus: () => { hosts: readonly AutomationHost[] };
  subscribeHubStatus: (fn: () => void) => () => void;
}): ReturnType<typeof createAutomationsFeature> {
  return createAutomationsFeature({
    api: http,
    cache,
    shell: { getHubStatus: opts.getHubStatus, subscribeHubStatus: opts.subscribeHubStatus, sessionHash, remoteHost },
  });
}
