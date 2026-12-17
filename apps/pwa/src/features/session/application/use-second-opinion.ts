/**
 * EPIC-P117 T117.12 — die Aufträge der Zweitmeinung einer Quelle (ADR-0155 §3): ein Stand je Session aus
 * `GET …/second-opinion`, frisch gehaltet, solange ein Auftrag offen ist. Offline bleibt der letzte Stand
 * mit Zeitstempel stehen (K10); ein Fehler wird sichtbar, nie still. Ein Store je Session: die Zeilen der
 * Antwort abonnieren nur die Aufträge (gleiche Referenz, solange sich nichts ändert — K2), die Karten
 * zusätzlich den Zeitpunkt des letzten Stands.
 */
import { useCallback, useEffect, useState } from "preact/hooks";
import { useSyncExternalStore } from "preact/compat";
import type { SecondOpinionLinkDto } from "../domain/second-opinion-dto.ts";
import { secondOpinionOpen } from "../domain/second-opinion-dto.ts";
import { useSessionApi } from "./use-session-api.ts";
import type { SessionAwareApi } from "./ports.ts";

export interface SecondOpinionMeta {
  /** Zeitpunkt des letzten gelesenen Stands; null = noch keiner. */
  fetchedAt: string | null;
  error: string | null;
  unknown: number;
  unreadable: number;
}

const LEER: SecondOpinionMeta = { fetchedAt: null, error: null, unknown: 0, unreadable: 0 };
const POLL_MS = 2500;

interface Eintrag {
  links: readonly SecondOpinionLinkDto[];
  meta: SecondOpinionMeta;
  hoerer: Set<() => void>;
  timer: ReturnType<typeof setTimeout> | null;
  laden: Promise<void> | null;
  api: Pick<SessionAwareApi, "secondOpinionLinks"> | null;
}

const eintraege = new Map<string, Eintrag>();

function eintrag(sessionId: string): Eintrag {
  let e = eintraege.get(sessionId);
  if (!e) {
    e = { links: [], meta: LEER, hoerer: new Set(), timer: null, laden: null, api: null };
    eintraege.set(sessionId, e);
  }
  return e;
}

function planen(sessionId: string): void {
  const e = eintrag(sessionId);
  if (e.timer !== null) clearTimeout(e.timer);
  e.timer = null;
  if (e.hoerer.size === 0 || e.api === null || !e.links.some(secondOpinionOpen)) return;
  e.timer = setTimeout(() => void laden(sessionId), POLL_MS);
}

async function laden(sessionId: string): Promise<void> {
  const e = eintrag(sessionId);
  if (e.laden !== null || e.api === null) return;
  e.laden = (async () => {
    try {
      const projection = await e.api!.secondOpinionLinks(sessionId);
      const naechste = [...projection.requests];
      // Gleicher Inhalt, gleiche Referenz: die Zeilen der Antwort rendern nicht neu, nur der Zeitstempel geht voran.
      if (JSON.stringify(naechste) !== JSON.stringify(e.links)) e.links = naechste;
      e.meta = { fetchedAt: new Date().toISOString(), error: null, unknown: projection.unknown, unreadable: projection.unreadable };
    } catch (err) {
      e.meta = { ...e.meta, error: err instanceof Error ? err.message : String(err) };
    } finally {
      e.laden = null;
      for (const cb of e.hoerer) cb();
      planen(sessionId);
    }
  })();
  return e.laden;
}

/** Kopie aus features/knowledge/application/use-online.ts (EPIC-P117 T117.12): online oder nicht, live mit den Ereignissen des Browsers. */
export function useSecondOpinionOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Nach einem Versand oder Abbruch: den Stand der Quelle neu lesen (die Karte entsteht aus dem Journal, nicht aus der Antwort). */
export function secondOpinionNeuLaden(sessionId: string): void {
  void laden(sessionId);
}

/** Die Aufträge der Quelle — nur eine neue Referenz, wenn sie sich ändern. */
export function useSecondOpinionLinks(sessionId: string | undefined): readonly SecondOpinionLinkDto[] {
  const api = useSessionApi();
  const { subscribe, getLinks } = useStore(sessionId, api);
  return useSyncExternalStore(subscribe, getLinks, getLinks);
}

/** Zeitpunkt, Fehler und Zähler des letzten Stands derselben Quelle. */
export function useSecondOpinionMeta(sessionId: string | undefined): SecondOpinionMeta {
  const api = useSessionApi();
  const { subscribe, getMeta } = useStore(sessionId, api);
  return useSyncExternalStore(subscribe, getMeta, getMeta);
}

function useStore(sessionId: string | undefined, api: Pick<SessionAwareApi, "secondOpinionLinks">) {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (sessionId === undefined) return () => undefined;
      const e = eintrag(sessionId);
      e.api = api;
      e.hoerer.add(cb);
      if (e.meta.fetchedAt === null) void laden(sessionId);
      else planen(sessionId);
      const online = () => void laden(sessionId);
      window.addEventListener("online", online);
      return () => {
        e.hoerer.delete(cb);
        window.removeEventListener("online", online);
        if (e.hoerer.size === 0 && e.timer !== null) {
          clearTimeout(e.timer);
          e.timer = null;
        }
      };
    },
    [sessionId, api],
  );
  const getLinks = useCallback(() => (sessionId === undefined ? [] : eintrag(sessionId).links), [sessionId]);
  const getMeta = useCallback(() => (sessionId === undefined ? LEER : eintrag(sessionId).meta), [sessionId]);
  return { subscribe, getLinks, getMeta };
}
