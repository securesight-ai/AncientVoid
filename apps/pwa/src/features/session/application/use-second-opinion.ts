/**
 * EPIC-P117 T117.12 — die Aufträge der Zweitmeinung einer Quelle (ADR-0155 §3) für die Oberfläche: Hooks
 * über dem beobachtbaren Stand je Session (Hafen `secondOpinionStand`). Offline bleibt der letzte Stand mit
 * Zeitstempel stehen (K10); ein Fehler wird sichtbar, nie still.
 */
import { useMemo, useState } from "preact/hooks";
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
function useSecondOpinionMeta(sessionId: string | undefined): SecondOpinionMeta {
  const stand = useStand(sessionId);
  return useSyncExternalStore(stand.subscribe, stand.getMeta, stand.getMeta);
}

function useStand(sessionId: string | undefined): SecondOpinionStand {
  const api = useSessionApi();
  return useMemo(() => (sessionId === undefined ? OHNE : api.secondOpinionStand(sessionId)), [api, sessionId]);
}

/**
 * Die Karte einer Zweitmeinung: der Auftrag und der Stand der Quelle, das Abbrechen (nur dieser Auftrag, danach
 * wird der Stand neu gelesen) und das Lesen des Ergebnisses — Text über den Blob-Weg der Quelle, nie gerendert.
 */
export function useSecondOpinionCard(sessionId: string, requestId: string) {
  const api = useSessionApi();
  const link = useSecondOpinionLinks(sessionId).find((l) => l.requestId === requestId);
  const meta = useSecondOpinionMeta(sessionId);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<"" | "open" | "loading">("");
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abort = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await api.secondOpinionAbort(sessionId, requestId);
      void api.secondOpinionStand(sessionId).refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** Das Ergebnis lesen oder wieder zuklappen: Text der Antwort — was das Ziel schreibt, ist Daten. */
  const toggleResult = async (): Promise<void> => {
    if (show === "open") return setShow("");
    setShow("loading");
    try {
      setText(await api.eventBlob(sessionId, link?.result?.blobRef ?? ""));
      setShow("open");
    } catch (err) {
      setShow("");
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return { link, meta, busy, show, text, error, abort, toggleResult };
}
