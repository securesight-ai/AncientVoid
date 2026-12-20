/**
 * P112 T112.74 — Access-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Clipboard bleibt in main (shared/clipboard-copy nicht allowlisted).
 */
import { createAccessFeature } from "../features/access/index.ts";
import { createAccessHttpClient } from "../features/access/infrastructure/api.ts";
import { onSecretHold } from "../shared/session/secret-hold.ts";
import { sessionHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";

export function wireAccessFeature(opts: {
  copyPath: (text: string) => Promise<boolean>;
}): ReturnType<typeof createAccessFeature> {
  return createAccessFeature({
    api: createAccessHttpClient(appHttp),
    copy: { copyPath: opts.copyPath },
    shell: { sessionHash },
    secretHold: { onSecretHold },
  });
}
