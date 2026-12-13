import { useEffect, useState } from "preact/hooks";
import type { VcsSurface } from "@ancientvoid/contracts";
import type { VcsClient, VcsSession } from "./ports.ts";

/** Pro Session einmal laden; Fehler → leere Rail (kein toter Knopf). */
export function useVcsSurfaces(session: VcsSession, api: VcsClient): VcsSurface[] {
  const [surfaces, setSurfaces] = useState<VcsSurface[]>([]);
  useEffect(() => {
    let alive = true;
    api
      .surfaces(session.id, session.hostId)
      .then((r) => {
        if (alive) setSurfaces(r.surfaces);
      })
      .catch(() => {
        if (alive) setSurfaces([]);
      });
    return () => {
      alive = false;
    };
  }, [session.id, session.hostId, session.project, api]);
  return surfaces;
}
