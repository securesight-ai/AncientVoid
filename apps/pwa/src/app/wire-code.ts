/**
 * P112 T112.79 — Code-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createCodeFeature } from "../features/code/index.ts";
import { createCodeHttpClient } from "../features/code/infrastructure/api.ts";
import { registerField, touchField } from "./command-context.ts";
import { codeHash, sessionHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";

const http = createCodeHttpClient(appHttp);

/** Einmal aus wirePwaFrame; liefert CodePane für SessionCodeKit. */
export function wireCodeFeature(opts: {
  openContent: (ref: {
    sessionId: string;
    hostId?: string;
    content?: Record<string, unknown> & { kind: string };
  }) => boolean;
}): ReturnType<typeof createCodeFeature> {
  return createCodeFeature({
    api: http,
    shell: {
      codeHash,
      sessionHash,
      registerField: (id, field) => registerField(id as never, field),
      touchField: (id) => touchField(id as never),
    },
    openContent: opts.openContent,
  });
}
