/**
 * EPIC-P106 T106.78 / EPIC-P112 T112.42: öffentliche Tür des entire-Features —
 * nur für Hub-Komposition und Routen.
 */
import { EntireService } from "./application/service.ts";
import type { EntireIo } from "./application/ports.ts";
import { createNodeEntireIo } from "./infrastructure/node-io.ts";

export function defaultEntireIo(): EntireIo {
  return createNodeEntireIo();
}

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface EntirePorts {
  /** Leerer Git-Ordner des Hubs als Arbeitsverzeichnis der cli. */
  root: string;
  /** Sichtbares Protokoll der Brücke (unbekanntes Format, kein JSON). */
  log: (line: string) => void;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeEntireIo()`. */
  io: EntireIo;
  /** Prozessumgebung der CLI-Aufrufe. */
  env: NodeJS.ProcessEnv;
}

export function createEntireFeature(ports: EntirePorts): EntireService {
  return new EntireService({ root: ports.root, log: ports.log, io: ports.io, env: ports.env });
}

export type { EntireIo } from "./application/ports.ts";
export type { EntireService } from "./application/api.ts";
