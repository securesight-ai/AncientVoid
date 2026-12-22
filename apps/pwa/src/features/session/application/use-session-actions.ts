import { useEffect, useMemo, useState } from "preact/hooks";
import type { ApprovalRequest } from "../domain/hub-dto.ts";
import type { DiffHunk } from "../domain/diff-dto.ts";
import type { SessionAwareApi } from "./ports.ts";
import { useSessionApi } from "./use-session-api.ts";

/** Takt, in dem die offenen Freigaben einer Sitzung nachgefragt werden. */
const APPROVALS_POLL_MS = 2000;

/** Offene Freigaben der Sitzung (T7.2). Ein Fehlschlag lässt die Karten stehen (BUG-0045); unveränderte Listen setzen keinen neuen State. */
export function usePendingApprovals(api: SessionAwareApi, sessionId: string) {
  const [items, setItems] = useState<ApprovalRequest[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .approvals("pending")
        .then((all) => {
          if (!alive) return;
          const mine = all.filter((a) => a.sessionId === sessionId);
          setItems((prev) => (prev.length === mine.length && prev.every((p, i) => p.id === mine[i]!.id && p.status === mine[i]!.status) ? prev : mine));
        })
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, APPROVALS_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [sessionId, api]);
  const reload = () => void api.approvals("pending").then((all) => setItems(all.filter((a) => a.sessionId === sessionId)));
  return { items, reload };
}

/** Die Modelle eines Adapters; ein Fehlschlag lässt die Liste stehen (BUG-0049: das Auswahlfeld darf nicht zu Text und zurück werden). */
export function useAdapterModels(api: SessionAwareApi, adapter: string, enabled: boolean) {
  const [models, setModels] = useState<{ id: string; label?: string }[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    api
      .adapterModels(adapter)
      .then((res) => alive && setModels((prev) => (res.models && res.models.length > 0 ? res.models : prev)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [enabled, adapter, api]);
  return models;
}

/** Bildvorschau zu einem gelesenen Bild: Objekt-URL, die beim Abräumen freigegeben wird. */
export function useToolImageUrl(target: string, path: string, nachLaden: (() => void) | undefined, fehlerText: string) {
  const api = useSessionApi();
  const [url, setUrl] = useState("");
  const [fehler, setFehler] = useState("");
  useEffect(() => {
    let lebt = true;
    let objectUrl = "";
    setUrl("");
    setFehler("");
    api
      .toolImageBlobUrl(target, path)
      .then((u) => {
        objectUrl = u;
        if (lebt) {
          setUrl(u);
          // Byte für Byte wächst der Block erst jetzt — neu einhängen, sonst steht
          // die Bildunterschrift wieder unter dem Eingabefeld.
          nachLaden?.();
        } else URL.revokeObjectURL(u);
      })
      .catch(() => {
        if (lebt) {
          setFehler(fehlerText);
          nachLaden?.();
        }
      });
    return () => {
      lebt = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, target, path]);
  return { url, fehler };
}

/** Einzelaufrufe der Sitzungsansicht, die keinen eigenen Ladezustand haben. */
export function useSessionActions(
  api: Pick<SessionAwareApi, "sessionDiffHunk" | "requestBudgetTopUp" | "applyToProject" | "handoverReclaim" | "steer">,
) {
  return useMemo(() => ({
    /** Den vollen Hunk nachladen; `undefined`, wenn er fehlt. */
    loadHunk: async (sessionId: string, path: string, commit: string | undefined, index: number): Promise<DiffHunk | undefined> =>
      (await api.sessionDiffHunk(sessionId, path, commit)).hunks[index],
    requestBudgetTopUp: (sessionId: string, usd: number) => api.requestBudgetTopUp(sessionId, usd),
    applyToProject: (sessionId: string) => api.applyToProject(sessionId),
    reclaimLead: (sessionId: string) => api.handoverReclaim(sessionId),
    configure: (sessionId: string, patch: { model?: string; permissionMode?: string }) =>
      api.steer(sessionId, { kind: "configure", ...patch }),
  }), [api]);
}

export const useOwnSessionActions = () => useSessionActions(useSessionApi());

/** Das Aufwärmen eines lokalen Modells (`av-evo/…`): der Antwortstrom kommt als `Response`, `null` heißt „nicht lokal“. */
export function useWarmEvo(api: Pick<SessionAwareApi, "warmEvo">) {
  return useMemo(() => (model: string, signal: AbortSignal) => api.warmEvo(model, signal), [api]);
}
