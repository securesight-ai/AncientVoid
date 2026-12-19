/**
 * P112 T112.94 — Git-Graph-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { h } from "preact";
import { createGitGraphFeature } from "../features/git-graph/index.ts";
import { createGitGraphApiFor } from "../features/git-graph/infrastructure/api.ts";
import { appHttp } from "../shared/session/http.ts";
// Ebenen-Meldung (bestehende Baseline-Kante).
import { openLayer } from "./layers.ts";
import type { FrameUse } from "./frame-providers.ts";
import type { SessionGitGraphKit } from "../features/session/application/frame.ts";

/** Einmal aus wirePwaFrame; liefert das Kit für die Session-Fläche. */
export function wireGitGraphFeature(use: FrameUse): SessionGitGraphKit {
  const feature = use(createGitGraphFeature({ apiFor: createGitGraphApiFor(appHttp), openFiles: () => openLayer("files") }));
  return { GitGraphPane: (props) => h(feature.GitGraphPane, props) };
}
