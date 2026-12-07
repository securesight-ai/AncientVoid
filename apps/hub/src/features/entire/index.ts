/** EPIC-P106 T106.78: öffentliche Tür des entire-Features — nur für Hub-Komposition und Routen. */
import { EntireService } from "./application/service.ts";


/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface EntirePorts {
  /** Leerer Git-Ordner des Hubs als Arbeitsverzeichnis der cli. */
  root: string;
  /** Sichtbares Protokoll der Brücke (unbekanntes Format, kein JSON). */
  log: (line: string) => void;
}

export function createEntireFeature(ports: EntirePorts): EntireService {
  return new EntireService({ root: ports.root, log: ports.log });
}
