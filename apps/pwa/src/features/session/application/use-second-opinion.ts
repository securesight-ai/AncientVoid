/**
 * EPIC-P117 T117.12 — die Aufträge der Zweitmeinung einer Quelle (ADR-0155 §3) für die Oberfläche: Hooks
 * über dem beobachtbaren Stand je Session (Hafen `secondOpinionStand`). Offline bleibt der letzte Stand mit
 * Zeitstempel stehen (K10); ein Fehler wird sichtbar, nie still.
 */
import { useMemo } from "preact/hooks";
import { useSyncExternalStore } from "preact/compat";
import { useSessionApi } from "./use-session-api.ts";
import type { SecondOpinionLinkDto, SecondOpinionMeta, SecondOpinionStand, SecondOpinionWunsch } from "../domain/second-opinion-dto.ts";

const SECOND_OPINION_META_LEER: SecondOpinionMeta = { fetchedAt: null, error: null, unknown: 0, unreadable: 0 };
/** Dieselbe Referenz je Aufruf: `useSyncExternalStore` wertet eine neue als Wechsel und rendert endlos — Zeilen ohne `sessionRef` (Popout, fremder Host) fror das ein. */
const SECOND_OPINION_LINKS_LEER: readonly SecondOpinionLinkDto[] = [];

const OHNE: SecondOpinionStand = {
  getLinks: () => SECOND_OPINION_LINKS_LEER,
  getMeta: () => SECOND_OPINION_META_LEER,
  subscribe: () => () => undefined,
  refresh: async () => undefined,
};

/** Die Aufträge der Quelle — nur eine neue Referenz, wenn sie sich ändern. */
export function useSecondOpinionLinks(sessionId: string | undefined): readonly SecondOpinionLinkDto[] {
  const stand = useStand(sessionId);
  return useSyncExternalStore(stand.subscribe, stand.getLinks, stand.getLinks);
}

/** Zeitpunkt, Fehler und Zähler des letzten Stands derselben Quelle. */
export function useSecondOpinionMeta(sessionId: string | undefined): SecondOpinionMeta {
  const stand = useStand(sessionId);
  return useSyncExternalStore(stand.subscribe, stand.getMeta, stand.getMeta);
}

function useStand(sessionId: string | undefined): SecondOpinionStand {
  const api = useSessionApi();
  return useMemo(() => (sessionId === undefined ? OHNE : api.secondOpinionStand(sessionId)), [api, sessionId]);
}

/** Die Aufrufe des Zweitmeinungs-Dialogs: Ziele, Modelle, Vorschau, Versand und das Nachlesen des Stands. */
export function useSecondOpinionCalls() {
  const api = useSessionApi();
  return useMemo(() => ({
    adapters: () => api.adapters(),
    models: (adapterId: string) => api.adapterModels(adapterId),
    preview: (sessionId: string, wunsch: SecondOpinionWunsch) => api.secondOpinionPreview(sessionId, wunsch),
    send: (sessionId: string, body: SecondOpinionWunsch & { consent: string }) => api.secondOpinionSend(sessionId, body),
    refresh: (sessionId: string) => api.secondOpinionStand(sessionId).refresh(),
    /** Einen Auftrag abbrechen und danach den Stand der Quelle neu lesen. */
    abort: async (sessionId: string, requestId: string) => {
      await api.secondOpinionAbort(sessionId, requestId);
      void api.secondOpinionStand(sessionId).refresh();
    },
    readBlob: (sessionId: string, blobRef: string) => api.eventBlob(sessionId, blobRef),
  }), [api]);
}
