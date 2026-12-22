/**
 * EPIC-P106 T106.78 / EPIC-P112 T112.42 — Composition-Bindung für `entire`:
 * Hub-Ordner der cli und Protokoll aus der Konfiguration; node:* hinter EntireIo.
 */
import { resolve } from "node:path";
import {
  createEntireFeature,
  defaultEntireIo,
  type EntireIo,
  type EntireService,
} from "../features/entire/index.ts";

export interface WireEntireInput {
  /** Hub-Datenverzeichnis; die Brücke bekommt darunter `entire-cwd`. */
  dataDir: string;
  logger: { warn(message: string, fields?: Record<string, unknown>): void };
  /** Tests können den Port überschreiben; Production: defaultEntireIo(). */
  io?: EntireIo;
}

export function wireEntire(input: WireEntireInput): EntireService {
  return createEntireFeature({
    root: resolve(input.dataDir, "entire-cwd"),
    log: (line) => input.logger.warn(line),
    io: input.io ?? defaultEntireIo(),
    env: process.env,
  });
}
