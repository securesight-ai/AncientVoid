import { useEffect, useState } from "preact/hooks";
import type { LoopTarget, ModelOption } from "@ancientvoid/contracts";
import type { LoopCatalog, LoopsClient } from "./ports.ts";

export type ModelCatalog = { adapterId: string; models: ModelOption[] | null; defaultModel: string | null; customIds: string[] };

/** ADR-0140: der Modell-Katalog des gewählten Adapters; lädt er nicht, bleibt `models` leer (freier Text). */
export function useModelCatalog(api: LoopCatalog, adapterId: string): ModelCatalog | null {
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .adapterModels(adapterId)
      .then((res) => {
        if (alive) setCatalog({ adapterId, models: res.models, defaultModel: res.defaultModel, customIds: res.customIds ?? [] });
      })
      .catch(() => alive && setCatalog({ adapterId, models: null, defaultModel: null, customIds: [] }));
    return () => {
      alive = false;
    };
  }, [api, adapterId]);
  return catalog;
}

/** Die wählbaren Ziele (Aufgaben, Epics …) eines Loops im Projekt — geladen, sobald die Liste offen ist. */
export function useLoopTargets(api: Pick<LoopsClient, "loopTargets">, loopId: string, project: string, open: boolean) {
  const [state, setState] = useState<{ project: string; targets: LoopTarget[]; error?: string } | null>(null);
  useEffect(() => {
    if (!open || !project) return;
    let alive = true;
    api
      .loopTargets(loopId, project)
      .then((targets) => alive && setState({ project, targets }))
      .catch((err) => alive && setState({ project, targets: [], error: err instanceof Error ? err.message : String(err) }));
    return () => {
      alive = false;
    };
  }, [api, loopId, project, open]);
  return state;
}
