/**
 * EPIC-P112 T112.52 — Datei-Ports für sessions (application bleibt ohne node:fs).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { readFile, readdir, rm } from "node:fs/promises";

export function hubPathExists(path: string): boolean {
  return existsSync(path);
}

/** Worker-Log lesen — I/O, deshalb in infrastructure (T101.18 / T112.52). */
export async function nativeIdFromWorkerLog(
  dataDir: string,
  sessionId: string,
): Promise<string | undefined> {
  try {
    const text = await readFile(
      join(dataDir, "workers", `ancientvoid-${sessionId}.log`),
      "utf8",
    );
    const ids = [...text.matchAll(/"session(?:ID|_id)"\s*:\s*"([^"]+)"/g)];
    return ids.at(-1)?.[1];
  } catch {
    return undefined;
  }
}

export async function purgeSessionFiles(
  dataDir: string,
  sessionId: string,
): Promise<void> {
  const workers = join(dataDir, "workers");
  const bridges = join(dataDir, "bridges");
  try {
    for (const name of await readdir(workers)) {
      if (
        name === `ancientvoid-${sessionId}.log` ||
        name.startsWith(`ancientvoid-${sessionId}.`)
      ) {
        await rm(join(workers, name), { force: true }).catch(() => undefined);
      }
    }
  } catch {
    /* workers-Dir fehlt */
  }
  await rm(join(bridges, `${sessionId}.mcp.json`), { force: true }).catch(
    () => undefined,
  );
}
