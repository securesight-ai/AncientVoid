import { useEffect, useState } from "preact/hooks";
import type { SessionAwareApi } from "./ports.ts";

/**
 * Die Modelle des gewählten Ziel-Adapters, wenn er die Wahl beim Start erlaubt. Ein Zielwechsel setzt die
 * Modellwahl zurück; ein Fehlschlag lässt die Liste leer (das Feld bleibt „Standard“).
 */
export function useTargetModels(api: Pick<SessionAwareApi, "adapterModels">, target: string, canPickModel: boolean) {
  const [model, setModel] = useState("");
  const [models, setModels] = useState<{ id: string }[]>([]);
  useEffect(() => {
    setModel("");
    setModels([]);
    if (!target || !canPickModel) return;
    let alive = true;
    api.adapterModels(target).then((r) => alive && setModels(r.models ?? [])).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, target, canPickModel]);
  return { model, setModel, models };
}
