import type { VcsProviderId, VcsSurface } from "@ancientvoid/contracts";
import { forgeHash, gitHash } from "../../app/route.ts";
import { remoteHost } from "../../shared/api.ts";

export { DEFAULT_VCS_COLORS } from "../../app/appearance.ts";

export const VCS_LABEL_KEY: Record<VcsProviderId, string> = {
  git: "vcs.git",
  gitlab: "vcs.gitlab",
  github: "vcs.github",
  entire: "vcs.entire",
};

export function vcsCssVar(id: VcsProviderId): string {
  return `--vcs-${id}`;
}

/**
 * Hybrid-Open (ADR-0136): Session-Tab wenn vorhanden, sonst externe URL.
 * `external` ohne URL ist ein No-Op (Provider ohne Fläche).
 */
export function openVcsSurface(
  surface: VcsSurface,
  session: { id: string; hostId?: string | null },
): void {
  const host = remoteHost(session.hostId);
  if (surface.open.mode === "session-tab") {
    location.hash = surface.open.tab === "forge" ? forgeHash(session.id, host) : gitHash(session.id, host);
    return;
  }
  if (surface.externalUrl) {
    window.open(surface.externalUrl, "_blank", "noopener,noreferrer");
  }
}
