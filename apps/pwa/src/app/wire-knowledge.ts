/**
 * P112 T112.88 — Wissens-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createKnowledgeFeature } from "../features/knowledge/index.ts";
import { createKnowledgeHttpClient } from "../features/knowledge/infrastructure/api.ts";
import { readKnowledgeSnapshot, writeKnowledgeSnapshot } from "../features/knowledge/infrastructure/knowledge-cache.ts";
import { vaultKnowledgeHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";

const http = createKnowledgeHttpClient(appHttp);

/** Einmal aus wirePwaFrame; liefert KnowledgePanel. */
export function wireKnowledgeFeature(): ReturnType<typeof createKnowledgeFeature> {
  return createKnowledgeFeature({
    api: http,
    cache: { read: readKnowledgeSnapshot, write: writeKnowledgeSnapshot },
    shell: { vaultKnowledgeHash },
  });
}
