/**
 * P112 T112.94 — Git-Graph-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { h } from "preact";
import { createGitGraphFeature } from "../features/git-graph/index.ts";
import { gitGraphApiFor } from "../features/git-graph/infrastructure/api.ts";
// Ebenen-Meldung über session-deps (bestehende Baseline-Kante).
import { openLayer } from "../features/session/session-deps.ts";
import type { SessionGitGraphKit } from "../features/session/application/frame.ts";

/** Einmal aus wirePwaFrame; liefert das Kit für die Session-Fläche. */
export function wireGitGraphFeature(): SessionGitGraphKit {
  const feature = createGitGraphFeature({ apiFor: gitGraphApiFor, openFiles: () => openLayer("files") });
  return { GitGraphPane: (props) => h(feature.GitGraphPane, props) };
}
