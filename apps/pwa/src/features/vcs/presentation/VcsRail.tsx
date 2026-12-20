import type { VcsSurface } from "@ancientvoid/contracts";
import { useVcsFrame } from "../application/frame-context.ts";
import { VCS_LABEL_KEY } from "../domain/labels.ts";
import { useVcsSurfaces } from "../application/use-vcs-surfaces.ts";
import type { VcsClient, VcsHashes, VcsSession } from "../application/ports.ts";
import { t, tVcs } from "../i18n.ts";
import { openVcsSurface } from "./open-surface.ts";

function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => params[key] ?? "");
}

/** WF3-Kürzel links unten auf der Session-Karte — nur verfügbare Provider. */
export function VcsRail({ session, name }: { session: VcsSession; name: string }) {
  const { api } = useVcsFrame();
  const surfaces = useVcsSurfaces(session, api);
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
  const { hashes } = useVcsFrame();
  const label = t(VCS_LABEL_KEY[surface.id]);
  return (
    <button
      type="button"
      class="vcs-chip"
      data-vcs={surface.id}
      data-testid={`vcs-chip-${surface.id}`}
      aria-label={fill(tVcs("vcs.open_for"), { provider: label, name })}
      title={label}
      onClick={() => openVcsSurface(surface, session, hashes)}
    >
      {surface.abbrev}
    </button>
  );
}
