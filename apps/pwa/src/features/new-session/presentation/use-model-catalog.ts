import { useEffect, useRef, useState } from "preact/hooks";
import type { NewSessionClient, NewSessionModel } from "../application/ports.ts";

/** ADR-0018/0060: Modellkatalog des Harness, inklusive eigener Modelle. */
export function useModelCatalog(api: NewSessionClient, adapter: string, modelChoice: boolean) {
  const [model, setModel] = useState("");
  const [catalog, setCatalog] = useState<NewSessionModel[] | null>(null);
  const [defaultModel, setDefaultModel] = useState<string | null>(null);
  // ADR-0060: eigene Modelle/Endpunkte; `catalogTick` lädt den Katalog nach dem Anlegen neu.
  const [customIds, setCustomIds] = useState<string[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogTick, setCatalogTick] = useState(0);
  const pendingPick = useRef<string | null>(null);
  useEffect(() => {
    setModel("");
    setCatalog(null);
    setDefaultModel(null);
    setCustomIds([]);
    setCatalogError(null);
    if (!modelChoice) return;
    let alive = true;
    api
      .adapterModels(adapter)
      .then((res) => {
        if (!alive) return;
        setCatalog(res.models);
        setDefaultModel(res.defaultModel);
        setCustomIds(res.customIds ?? []);
        setCatalogError(res.catalogError ?? null);
        // The registration's default is what "Standard des Harness" runs —
        // preselect it so the dropdown shows the actual model from the start.
        if (pendingPick.current) setModel(pendingPick.current);
        else if (typeof res.defaultModel === "string" && res.defaultModel) setModel(res.defaultModel);
        pendingPick.current = null;
      })
      .catch(() => alive && setCatalog(null));
    return () => {
      alive = false;
    };
  }, [adapter, modelChoice, api, catalogTick]);
  const refreshCatalog = (pick?: string) => {
    if (pick) pendingPick.current = pick;
    setCatalogTick((tick) => tick + 1);
  };
  return { model, setModel, catalog, defaultModel, customIds, catalogError, refreshCatalog, modelChoice };
}
