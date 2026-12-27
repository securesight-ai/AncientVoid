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
    shell: {
      sessionHash,
      // EPIC-P124 T124.5: die Eingabe-Origin im eigenen Fenster — ein eigenes Fenster, damit der Browser das Geräte-Zertifikat anbietet.
      openWindow: (url) => window.open(url, "ancientvoid-zugang"),
    },
    secretHold: { onSecretHold },
  });
}
