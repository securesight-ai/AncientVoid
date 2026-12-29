import { useEffect, useState } from "preact/hooks";
import type { SwarmClient } from "./ports.ts";

export function useWorkflowModels(hub: SwarmClient, adapter: string) {
  const [catalog, setCatalog] = useState<{ adapter: string; ids: string[]; error: boolean }>();
  useEffect(() => {
    if (!adapter) return;
    let active = true;
    void hub.adapterModels(adapter).then(data => {
      const ids = [...new Set([...(data.models ?? []).map(m => m.id), ...data.customIds ?? []])];
      if (active) setCatalog({ adapter, ids, error: !!data.catalogError });
    }).catch(() => {
      if (active) setCatalog({ adapter, ids: [], error: true });
    });
    return () => { active = false; };
  }, [hub, adapter]);
  return catalog?.adapter === adapter ? catalog : undefined;
}

export function useProjectCatalog(hub: SwarmClient, project: string) {
  const [catalog, setCatalog] = useState<{ project: string; names: string[]; workflows: string[]; error: boolean }>();
  useEffect(() => {
    if (!project) return;
    let active = true;
    void hub.skills(project).then(({ items }) => {
      const names = (kind: string) => items.filter(i => i.kind === kind && /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,95}$/.test(i.name)).map(i => i.name);
      if (active) setCatalog({ project, names: names("skill"), workflows: names("workflow"), error: false });
    }).catch(() => {
      if (active) setCatalog({ project, names: [], workflows: [], error: true });
    });
    return () => { active = false; };
  }, [hub, project]);
  return catalog?.project === project ? catalog : undefined;
}
