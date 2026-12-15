import type { VcsSurface } from "@ancientvoid/contracts";
import { VCS_LABEL_KEY } from "../domain/labels.ts";
import { useVcsSurfaces } from "../application/use-vcs-surfaces.ts";
import type { VcsClient, VcsHashes, VcsSession } from "../application/ports.ts";
import { t, tVcs } from "../i18n.ts";
import { openVcsSurface } from "./open-surface.ts";

let vcsApi: VcsClient | null = null;
let vcsHashes: VcsHashes | null = null;

/** Wird von createVcsFeature gesetzt. */
export function setVcsDeps(api: VcsClient, hashes: VcsHashes): void {
  vcsApi = api;
  vcsHashes = hashes;
}

function requireApi(): VcsClient {
  if (!vcsApi) throw new Error("vcs: API nicht verdrahtet");
  return vcsApi;
}

function requireHashes(): VcsHashes {
  if (!vcsHashes) throw new Error("vcs: Hashes nicht verdrahtet");
  return vcsHashes;
}

function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => params[key] ?? "");
}

/** WF3-Kürzel links unten auf der Session-Karte — nur verfügbare Provider. */
export function VcsRail({ session, name }: { session: VcsSession; name: string }) {
  const surfaces = useVcsSurfaces(session, requireApi());
  if (surfaces.length === 0) return null;
  return (
    <div class="vcs-rail" role="group" aria-label={fill(tVcs("vcs.rail_label"), { name })}>
      {surfaces.map((s) => (
        <VcsChip key={s.id} surface={s} session={session} name={name} />
      ))}
    </div>
  );
}

function VcsChip({ surface, session, name }: { surface: VcsSurface; session: VcsSession; name: string }) {
  const label = t(VCS_LABEL_KEY[surface.id]);
  return (
    <button
      type="button"
      class="vcs-chip"
      data-vcs={surface.id}
      data-testid={`vcs-chip-${surface.id}`}
      aria-label={fill(tVcs("vcs.open_for"), { provider: label, name })}
      title={label}
      onClick={() => openVcsSurface(surface, session, requireHashes())}
    >
      {surface.abbrev}
    </button>
  );
}
