import { mkdir, rm } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import type { SecondOpinionDirs } from "../application/second-opinion-ports.ts";

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WARNUNG = "second-opinion dir not removed";

/**
 * EPIC-P117 T117.10 — das leere Verzeichnis je Ziel der Zweitmeinung (ADR-0155 §3 „Ziel“):
 * `<dataDir>/second-opinion/<requestId>/`, ohne Git und ohne Arbeitsbaum. Der Pfad folgt aus der
 * Anfrage — keine Zustandsquelle (K7): ein Verzeichnis, das ein Absturz zurücklässt, ist leer und
 * verschwindet mit dem nächsten Entfernen. Entfernen wirft nie (Log-Zeile statt Wurf) und fasst nur
 * Pfade an, die ein Ziel-Verzeichnis sind.
 */
export function createSecondOpinionDirs(dataDir: string, warn: (msg: string, fields: Record<string, unknown>) => void): SecondOpinionDirs {
  const root = `${join(dataDir, "second-opinion")}${sep}`;
  const istZiel = (path: string): boolean => path.startsWith(root) && REQUEST_ID.test(basename(path));
  return {
    async make(requestId) {
      // Nie ein Pfad aus einer Anfrage ungeprüft: die ID ist eine UUID oder es gibt kein Verzeichnis.
      if (!REQUEST_ID.test(requestId)) throw new Error(`Zweitmeinung: ungültige Anfrage-ID für ein Ziel-Verzeichnis: ${requestId.slice(0, 80)}`);
      const path = join(dataDir, "second-opinion", requestId);
      await mkdir(path, { recursive: true, mode: 0o700 });
      return path;
    },
    async remove(path) {
      if (!istZiel(path)) {
        warn(WARNUNG, { path, err: "kein Ziel-Verzeichnis unter second-opinion/<requestId> — nicht angefasst" });
        return;
      }
      try {
        await rm(path, { recursive: true, force: true });
      } catch (err) {
        warn(WARNUNG, { path, err: err instanceof Error ? err.message : String(err) });
      }
    },
    istZiel,
  };
}
