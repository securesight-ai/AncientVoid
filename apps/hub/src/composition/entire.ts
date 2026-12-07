/**
 * EPIC-P106 T106.78 — Composition-Bindung für `entire`: der Hub-Ordner der cli und
 * das Protokoll kommen aus der Konfiguration, das Feature kennt keine Pfade.
 */
import { resolve } from "node:path";
import { createEntireFeature } from "../features/entire/index.ts";
import type { EntireService } from "../features/entire/application/api.ts";

export interface WireEntireInput {
  /** Hub-Datenverzeichnis; die Brücke bekommt darunter `entire-cwd`. */
  dataDir: string;
  logger: { warn(message: string, fields?: Record<string, unknown>): void };
}

export function wireEntire(input: WireEntireInput): EntireService {
  return createEntireFeature({ root: resolve(input.dataDir, "entire-cwd"), log: (line) => input.logger.warn(line) });
}
