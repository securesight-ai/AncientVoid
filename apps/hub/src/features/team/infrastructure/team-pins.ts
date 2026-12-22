import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TeamPins, TeamPinsFile } from "../application/ports.ts";

/** Pins unter `data/teams/pins.json`; tmp+rename, damit nie ein halber Stand liegt (K7). */
export function createNodeTeamPins(dataDir: string): TeamPins {
  const dir = join(dataDir, "teams");
  const path = join(dir, "pins.json");
  const empty = (): TeamPinsFile => ({ v: 1, teams: [] });
  return {
    read: () => {
      if (!existsSync(path)) return empty();
      try {
        const raw = JSON.parse(readFileSync(path, "utf8")) as TeamPinsFile;
        return raw.v === 1 ? raw : empty();
      } catch {
        // Kaputte Datei: leer starten — Kopplung ist wiederholbar.
        return empty();
      }
    },
    write: (file) => {
      mkdirSync(dir, { recursive: true });
      const tmp = join(dir, `.pins-${randomUUID()}.tmp`);
      writeFileSync(tmp, JSON.stringify(file));
      renameSync(tmp, path);
    },
  };
}
