import { useEffect, useState } from "preact/hooks";
import type { ApprovalRequest } from "../domain/hub-dto.ts";
import type { SessionAwareApi } from "./ports.ts";
import { startPoll } from "./poll.ts";
import { useSessionApi } from "./use-session-api.ts";

/** Takt ohne lebende Leitung. Steht sie, meldet der Strom jede Änderung, und das Nachfragen fängt nur ab, was er nicht sagt. */
const APPROVALS_POLL_MS = 2000;
const APPROVALS_FALLBACK_MS = 10_000;
/** Der Hub zieht den Ablauf einer Freigabe erst beim Lesen nach, ohne Ereignis im Strom: so viel nach der Frist fragt die Ansicht einmal. */
const EXPIRY_SLACK_MS = 250;

const ofSession = (all: ApprovalRequest[], sessionId: string) => all.filter((a) => a.sessionId === sessionId);

/** Offene Freigaben der Sitzung (T7.2). Ein Fehlschlag lässt die Karten stehen (BUG-0045); unveränderte Listen setzen keinen neuen State.
 * `changeSeq` ist das jüngste Ereignis, das sie ändert (`liveRefreshOf`): es holt sie sofort. */
export function usePendingApprovals(api: SessionAwareApi, sessionId: string, changeSeq: number, live: boolean) {
  const [items, setItems] = useState<ApprovalRequest[]>([]);
  useEffect(
    () =>
      startPoll(
        () => api.approvals("pending"),
        (all) => {
          const mine = ofSession(all, sessionId);
          setItems((prev) => (prev.length === mine.length && prev.every((p, i) => p.id === mine[i]!.id && p.status === mine[i]!.status) ? prev : mine));
        },
        live ? APPROVALS_FALLBACK_MS : APPROVALS_POLL_MS,
      ),
    [sessionId, api, changeSeq, live],
  );
  // Eine abgelaufene Freigabe verschwindet ohne eigenes Ereignis: zur Frist wird einmal gefragt, und was nicht mehr offen ist, geht.
  const expiry = items.length === 0 ? Number.NaN : Math.min(...items.map((a) => Date.parse(a.timeoutAt)));
  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(
      () =>
        void api
          .approvals("pending")
          .then((all) => setItems(ofSession(all, sessionId).filter((a) => a.status === "pending")))
          .catch(() => undefined),
      Math.max(0, expiry - Date.now() + EXPIRY_SLACK_MS),
    );
    return () => clearTimeout(timer);
  }, [api, sessionId, expiry]);
  const reload = () => void api.approvals("pending").then((all) => setItems(ofSession(all, sessionId)));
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
