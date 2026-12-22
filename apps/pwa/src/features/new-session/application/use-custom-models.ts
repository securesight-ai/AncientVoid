import { useEffect, useState } from "preact/hooks";
import type { CustomModel, NewSessionClient, PiProviderBody } from "./ports.ts";
import { tNewSession } from "../i18n.ts";

type Api = Pick<NewSessionClient, "customModels" | "addCustomModel" | "removeCustomModel" | "addPiProvider">;

/** ADR-0060: eigene Modelle und Endpunkte — Liste, Anlegen, Entfernen mit `busy`/`error`/`note`.
 * `onSaved` meldet, dass der Hub das Modell angenommen hat (die Maske leert dann ihre Felder). */
export function useCustomModels(hub: Api, adapter: string, onChanged: (pick?: string) => void) {
  const [items, setItems] = useState<CustomModel[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const reload = () => hub.customModels().then((r) => setItems(r.items)).catch(() => undefined);
  useEffect(() => void reload(), []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  const saveModel = (input: { id: string; label: string; everywhere: boolean }, onSaved: () => void) =>
    run(async () => {
      const id = input.id.trim();
      await hub.addCustomModel({ id, ...(input.label.trim() ? { label: input.label.trim() } : {}), adapters: input.everywhere ? [] : [adapter] });
      onChanged(id);
      onSaved();
      await reload();
      setNote(tNewSession("newsession.model_saved"));
    });

  const saveEndpoint = (input: { name: string; baseUrl: string; apiKind: PiProviderBody["api"]; apiKey: string; modelId: string; context: string; reasoning: boolean; replace: boolean }) =>
    run(async () => {
      const ctx = Number(input.context);
      const res = await hub.addPiProvider(adapter, {
        name: input.name.trim(),
        baseUrl: input.baseUrl.trim(),
        api: input.apiKind,
        ...(input.apiKey.trim() ? { apiKey: input.apiKey.trim() } : {}),
        models: [{ id: input.modelId.trim(), ...(Number.isFinite(ctx) && ctx > 0 ? { contextWindow: ctx } : {}), ...(input.reasoning ? { reasoning: true } : {}) }],
        ...(input.replace ? { replace: true } : {}),
      });
      onChanged(`${input.name.trim()}/${input.modelId.trim()}`);
      await reload();
      setNote(res.created ? tNewSession("newsession.endpoint_added") : tNewSession("newsession.endpoint_replaced"));
    });

  const remove = (id: string) =>
    run(async () => {
      await hub.removeCustomModel(id);
      onChanged();
      await reload();
    });

  return { items, busy, error, note, saveModel, saveEndpoint, remove };
}
