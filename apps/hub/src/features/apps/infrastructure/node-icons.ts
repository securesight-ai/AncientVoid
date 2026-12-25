/**
 * EPIC-P125 T125.5: hier und nur hier liest apps die Symbolverzeichnisse — dieselben Orte wie
 * `iconIndexScanCommand` des Starters. Was davon zählt, entscheidet das Verzeichnis in `domain/`.
 */
import { readdir } from "node:fs/promises";
import { readFileSync, statSync } from "node:fs";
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

/** Alle SVG und PNG unter `dir` — rekursiv oder nur direkt darin; ein fehlendes Verzeichnis ist leer. */
async function imageFiles(dir: string, recursive: boolean): Promise<string[]> {
  try {
    // Ohne `stat` je Datei: Der Typ steht im Verzeichniseintrag; hunderttausend Abfragen blockierten den Hub eine Sekunde.
    const entries = await readdir(dir, { withFileTypes: true, ...(recursive ? { recursive: true } : {}) });
    return entries.flatMap((entry) => ((entry.isFile() || entry.isSymbolicLink()) && /\.(svg|png)$/.test(entry.name) ? [join(entry.parentPath, entry.name)] : []));
  } catch {
    return [];
  }
}

export async function readIconFiles(env: LauncherEnv): Promise<string[][]> {
  const dirs = iconDirs(env);
  // In den Themen zählt der ganze Baum, in den Pixmaps nur die Wurzel.
  const lists = await Promise.all(dirs.map((dir, at) => imageFiles(dir, at < dirs.length - 1)));
  return lists.map((files) => files.sort());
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
