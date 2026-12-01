import { useEffect, useState } from "preact/hooks";
import type { VcsSurface } from "@ancientvoid/contracts";
import { hostApi, type SessionRecord } from "../../shared/api.ts";

/** Pro Session einmal laden; Fehler → leere Rail (kein toter Knopf). */
export function useVcsSurfaces(session: SessionRecord): VcsSurface[] {
  const [surfaces, setSurfaces] = useState<VcsSurface[]>([]);
  useEffect(() => {
    let alive = true;
    hostApi(session.hostId)
      .vcsSurfaces(session.id)
      .then((r) => {
        if (alive) setSurfaces(r.surfaces);
      })
      .catch(() => {
        if (alive) setSurfaces([]);
      });
    return () => {
      alive = false;
    };
  }, [session.id, session.hostId, session.project]);
  return surfaces;
}
