/**
 * EPIC-P106 T106.7 — Composition-Bindung für vcs (ADR-0146): die Herkunfts-Ports zeigen auf
 * forge und entire. Die Zielwahl aus workspace bindet app-wiring (P112 T112.10).
 */
import type { VcsSurfacesReport } from "@ancientvoid/contracts";
import { parseRemoteUrl, remoteUrl } from "../features/forge/infrastructure/git.ts";
import { parseEntireOrigin } from "../features/entire/application/api.ts";
import { isGitWorkTree } from "../features/vcs/infrastructure/git-worktree.ts";
import { createVcsFeature, type VcsFeature, type VcsOrigins, type VcsSurfacesInput } from "../features/vcs/index.ts";

const origins: VcsOrigins = {
  remoteUrl,
  parseRemoteUrl,
  parseEntireOrigin: (origin) => parseEntireOrigin(origin) !== null,
};

/** Composition Root: bindet die Ports an forge und entire. */
export function wireVcs(): VcsFeature {
  return createVcsFeature({
    isGitWorkTree,
    origins,
  });
}

/** Die gebundene Funktion, unter dem Namen, den core bisher exportiert hat. */
export function listVcsSurfaces(input: VcsSurfacesInput): Promise<VcsSurfacesReport> {
  return wireVcs().api.list(input);
}
