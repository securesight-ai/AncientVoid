/**
 * EPIC-P106 T106.7 — Composition-Bindung für vcs (ADR-0146): die Herkunfts-Ports zeigen auf
 * forge und entire. Pfadprüfung kommt aus workspace (T106.41).
 */
import type { VcsSurfacesReport } from "@ancientvoid/contracts";
import { parseRemoteUrl, remoteUrl } from "../features/forge/infrastructure/git.ts";
import { parseEntireOrigin } from "../features/entire/application/api.ts";
import { isGitWorkTree } from "../features/vcs/infrastructure/git-worktree.ts";
import { createVcsFeature, type VcsFeature, type VcsOrigins, type VcsSurfacesInput } from "../features/vcs/index.ts";
import { workspaceProjects } from "./workspace.ts";

const origins: VcsOrigins = {
  remoteUrl,
  parseRemoteUrl,
  parseEntireOrigin: (origin) => parseEntireOrigin(origin) !== null,
};

/** Composition Root: bindet die Ports an forge, entire und workspace-Pfadprüfung. */
export function wireVcs(): VcsFeature {
  return createVcsFeature({
    isGitWorkTree,
    origins,
    isProjectPathAllowed: workspaceProjects().isProjectPathAllowed,
  });
}

/** Die gebundene Funktion, unter dem Namen, den core bisher exportiert hat. */
export function listVcsSurfaces(input: VcsSurfacesInput): Promise<VcsSurfacesReport> {
  return wireVcs().api.list(input);
}
