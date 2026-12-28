/**
 * EPIC-P117 T117.12 — der Stand der Zweitmeinung einer Quelle, je Session einmal im Speicher dieser
 * Seite (Kopie aus dem Journal der Quelle, `GET …/second-opinion`). Frisch gehalten, solange ein Auftrag
 * offen ist; offline bleibt der letzte Stand mit Zeitstempel stehen (K10); ein Fehler wird sichtbar, nie
 * still. Ein Eintrag je Session: die Zeilen der Antwort abonnieren nur die Aufträge (gleiche Referenz,
 * solange sich nichts ändert — K2), die Karten zusätzlich den Zeitpunkt des letzten Stands.
 * BUG-0446: nach einem Neuladen ohne Verbindung ist dieser Speicher leer — die Projektion kommt dann aus dem
 * Cache des Service Workers, und ihre Zeit ist die ihrer Speicherung, nicht die des Lesens.
 */
import type { SecondOpinionLinkDto, SecondOpinionMeta, SecondOpinionProjectionDto, SecondOpinionStand } from "../domain/second-opinion-dto.ts";
import { secondOpinionOpen } from "../domain/second-opinion-dto.ts";

const POLL_MS = 2500;
const LEER: SecondOpinionMeta = { fetchedAt: null, error: null, unknown: 0, unreadable: 0 };

interface Eintrag {
  links: readonly SecondOpinionLinkDto[];
  meta: SecondOpinionMeta;
  hoerer: Set<() => void>;
  timer: ReturnType<typeof setTimeout> | null;
  laden: Promise<void> | null;
  lesen: () => Promise<{ data: SecondOpinionProjectionDto; cachedAt: string | null }>;
}

const eintraege = new Map<string, Eintrag>();

function planen(e: Eintrag, sessionId: string): void {
  if (e.timer !== null) clearTimeout(e.timer);
  e.timer = null;
  if (e.hoerer.size === 0 || !e.links.some(secondOpinionOpen)) return;
  e.timer = setTimeout(() => void laden(sessionId), POLL_MS);
}

/** Neu lesen; läuft schon eine Lesung, wird sie mitgetragen. Offline bleibt der letzte Stand, der Fehler steht daran. */
function laden(sessionId: string): Promise<void> {
  const e = eintraege.get(sessionId);
  if (!e || e.laden !== null) return e?.laden ?? Promise.resolve();
  e.laden = (async () => {
    try {
      const { data: projection, cachedAt } = await e.lesen();
      const naechste = [...projection.requests];
      // Gleicher Inhalt, gleiche Referenz: die Zeilen der Antwort rendern nicht neu, nur der Zeitstempel geht voran.
      if (JSON.stringify(naechste) !== JSON.stringify(e.links)) e.links = naechste;
      e.meta = { fetchedAt: cachedAt ?? new Date().toISOString(), error: null, unknown: projection.unknown, unreadable: projection.unreadable };
    } catch (err) {
      e.meta = { ...e.meta, error: err instanceof Error ? err.message : String(err) };
    } finally {
      e.laden = null;
      for (const cb of e.hoerer) cb();
      planen(e, sessionId);
    }
  })();
  return e.laden;
}

/** Der beobachtbare Stand einer Quelle; `lesen` holt die Projektion ihrer Aufträge. */
export function secondOpinionStand(sessionId: string, lesen: Eintrag["lesen"]): SecondOpinionStand {
  let e = eintraege.get(sessionId);
  if (!e) {
    e = { links: [], meta: LEER, hoerer: new Set(), timer: null, laden: null, lesen };
    eintraege.set(sessionId, e);
  }
  const eintrag = e;
  return {
    getLinks: () => eintrag.links,
    getMeta: () => eintrag.meta,
    subscribe(cb) {
      eintrag.hoerer.add(cb);
      if (eintrag.meta.fetchedAt === null) void laden(sessionId);
      else planen(eintrag, sessionId);
      const online = () => void laden(sessionId);
      window.addEventListener("online", online);
      return () => {
        eintrag.hoerer.delete(cb);
        window.removeEventListener("online", online);
        if (eintrag.hoerer.size === 0 && eintrag.timer !== null) {
          clearTimeout(eintrag.timer);
          eintrag.timer = null;
        }
      };
    },
    refresh: () => laden(sessionId),
  };
}
