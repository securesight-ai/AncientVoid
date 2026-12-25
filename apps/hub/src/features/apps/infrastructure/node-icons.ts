/**
 * EPIC-P125 T125.5: hier und nur hier liest apps die Symbolverzeichnisse — dieselben Orte wie
 * `iconIndexScanCommand` des Starters. Was davon zählt, entscheidet das Verzeichnis in `domain/`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { imageMime } from "../domain/icon-index.ts";
import type { LauncherEnv } from "../domain/launcher-entry.ts";
import type { LauncherIcon } from "../application/ports.ts";

/** Größer als das größte Symbol: Was darüber hinausgeht, ist keins. */
const ICON_MAX_BYTES = 512 * 1024;
const PIXMAPS = "/usr/share/pixmaps";

/** Die Icon-Verzeichnisse in der Ordnung des Starters; die Pixmaps der Wurzel stehen zuletzt. */
function iconDirs(env: LauncherEnv): string[] {
  return [`${env.home}/.icons`, `${env.dataHome}/icons`, ...env.dataDirs.map((dir) => `${dir}/icons`), PIXMAPS];
}

function filesUnder(dir: string, recursive: boolean): string[] {
  try {
    const names = readdirSync(dir, recursive ? { recursive: true, encoding: "utf8" } : { encoding: "utf8" });
    return names.map((name) => join(dir, name)).filter((path) => {
      try {
        return statSync(path).isFile();
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

/** Alle SVG und PNG je Verzeichnis; was davon ein Symbol ist, entscheidet das Verzeichnis in `domain/`. */
export function readIconFiles(env: LauncherEnv): string[][] {
  const dirs = iconDirs(env);
  // In den Themen zählt der ganze Baum, in den Pixmaps nur die Wurzel.
  return dirs.map((dir, at) => filesUnder(dir, at < dirs.length - 1).filter((path) => /\.(svg|png)$/.test(path)).sort());
}

export function readIcon(path: string): LauncherIcon | null {
  try {
    if (statSync(path).size > ICON_MAX_BYTES) return null;
    const data = new Uint8Array(readFileSync(path));
    const mime = imageMime(data.subarray(0, 4096));
    return mime === null ? null : { data, mime };
  } catch {
    return null;
  }
}
