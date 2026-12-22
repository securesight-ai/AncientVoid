import { useEffect, useState } from "preact/hooks";
import { remoteHost } from "../../../shared/session/host.ts";
import { useFilesFrame } from "./frame-context.ts";

export type FileProject = { name: string; path: string; hostId?: string; hostLabel?: string };

/**
 * Projekte für die Quellenwahl: die dieses Hubs und, solange die Seitenleiste offen ist, die der erreichbaren
 * Maschinen der Flotte (über deren eigene Hub-API). `reachableHosts` ändert sich nur, wenn sich die Flotte ändert.
 */
export function useFileProjects(open: boolean, reachableHosts: string): FileProject[] {
  const { apiFor, getHubStatus } = useFilesFrame();
  const [projects, setProjects] = useState<FileProject[]>([]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    apiFor(null).projects().then((r) => alive && setProjects((prev) => [...r.projects.map((p) => ({ name: p.name, path: p.path })), ...prev.filter((p) => p.hostId)])).catch(() => undefined);
    // Andere Maschinen der Flotte: Projekte über deren eigene Hub-API, nur erreichbare Hosts.
    for (const h of getHubStatus().hosts) {
      const id = remoteHost(h.hostId);
      if (!id || h.state !== "reachable") continue;
      apiFor(id).projects().then((r) => {
        if (!alive) return;
        const label = h.label ?? id.slice(0, 8);
        setProjects((prev) => [...prev.filter((p) => p.hostId !== id), ...r.projects.map((p) => ({ name: p.name, path: p.path, hostId: id, hostLabel: label }))]);
      }).catch(() => undefined);
    }
    return () => { alive = false; };
  }, [open, reachableHosts]);
  return projects;
}
