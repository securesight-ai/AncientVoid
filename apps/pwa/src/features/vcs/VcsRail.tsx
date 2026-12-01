import { t } from "../../shared/i18n/index.ts";
import type { VcsSurface } from "@ancientvoid/contracts";
import type { SessionRecord } from "../../shared/api.ts";
import { openVcsSurface, VCS_LABEL_KEY, vcsCssVar } from "./providers.ts";
import { useVcsSurfaces } from "./use-vcs-surfaces.ts";

/** WF3-Kürzel links unten auf der Session-Karte — nur verfügbare Provider. */
export function VcsRail({ session, name }: { session: SessionRecord; name: string }) {
  const surfaces = useVcsSurfaces(session);
  if (surfaces.length === 0) return null;
  return (
    <div class="vcs-rail" role="group" aria-label={t("vcs.rail_label", { name })}>
      {surfaces.map((s) => (
        <VcsChip key={s.id} surface={s} session={session} name={name} />
      ))}
    </div>
  );
}

function VcsChip({ surface, session, name }: { surface: VcsSurface; session: SessionRecord; name: string }) {
  const label = t(VCS_LABEL_KEY[surface.id]);
  return (
    <button
      type="button"
      class="vcs-chip"
      style={{ "--vcs-chip": `var(${vcsCssVar(surface.id)})` } as Record<string, string>}
      data-vcs={surface.id}
      data-testid={`vcs-chip-${surface.id}`}
      aria-label={t("vcs.open_for", { provider: label, name })}
      title={label}
      onClick={() => openVcsSurface(surface, session)}
    >
      {surface.abbrev}
    </button>
  );
}
