/**
 * P112 T112.82 — Forge-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createForgeFeature } from "../features/forge/index.ts";
import { createForgeHttpClient } from "../features/forge/infrastructure/api.ts";
import { addSource } from "../features/session/session-deps.ts";
import { sessionHash } from "./route.ts";

const http = createForgeHttpClient();

/** Einmal aus wirePwaFrame; liefert ForgePanel für SessionForgeKit. */
export function wireForgeFeature(): ReturnType<typeof createForgeFeature> {
  return createForgeFeature({
    api: http,
    shell: {
      sessionHash,
      addSource: (target, ref) => {
        addSource(target, ref);
      },
    },
  });
}
