import type { VcsSurface } from "@ancientvoid/contracts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { VcsHashes } from "../application/ports.ts";

/**
 * Hybrid-Open (ADR-0138): Session-Tab wenn vorhanden, sonst externe URL.
 * `external` ohne URL ist ein No-Op (Provider ohne Fläche).
 */
export function openVcsSurface(
  surface: VcsSurface,
  session: { id: string; hostId?: string | null },
  hashes: VcsHashes,
): void {
  const host = remoteHost(session.hostId);
  if (surface.open.mode === "session-tab") {
    location.hash = surface.open.tab === "forge" ? hashes.forge(session.id, host) : hashes.git(session.id, host);
    return;
  }
  if (surface.externalUrl) {
    window.open(surface.externalUrl, "_blank", "noopener,noreferrer");
  }
}
