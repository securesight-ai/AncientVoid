import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Pfad zu einer Attrappen-CLI in `e2e/support/bin/`.
 *
 * BUG-0179: diese Attrappen sind Shebang-Skripte **ohne Endung**. Auf Windows konnte
 * CreateProcess damit nichts anfangen (`spawn ENOENT`), und die Suite zahlte das tagelang
 * mit `read ECONNRESET`. Behoben wird das an der einzigen richtigen Stelle — beim Starten:
 * `spawnArgv` in contracts stellt auf Windows das Node-Programm vor den Skriptpfad.
 *
 * Der erste Weg über `.cmd`-Wrapper plus Shell ist verworfen: die Shell-Schicht zerlegt
 * Stdio-Pipes und Exit-Semantik. Gemessen 2026-11-17: `codex/app-server.test.ts` lief 180 s
 * (13 × 15 s Timeout), weil die JSON-RPC-Antwort nicht zurückkam.
 */
const binDir = join(import.meta.dirname, "bin");

export function standIn(name: string): string {
  return join(binDir, name);
}

/**
 * Zustandsdatei der cliamp-Attrappe: der Hub legt sie bei gesetztem `playerCommand` als
 * `AV_CLIAMP_STATE` in seinen Wurzelordner (`hub.ts`). lesen/ändern gehen hier durch eine Hand,
 * damit keine Spec die Datei nebenher umschreibt (BUG-0433).
 */
export function cliampStatePath(hub: { root: string }): string {
  return join(hub.root, "cliamp-state.json");
}

/** Zustand lesen — wirft, wenn die Datei fehlt oder kein JSON ist; kein stilles Ersetzen durch Frischzustand. */
export async function readCliampState(hub: { root: string }): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(cliampStatePath(hub), "utf8")) as Record<string, unknown>;
}

/** Zustand ändern — atomar (Nachbardatei, dann umbenennen): die Attrappe liest die Datei in ihrem Ereignis-Strom. */
export async function patchCliampState(hub: { root: string }, patch: Record<string, unknown>): Promise<void> {
  const path = cliampStatePath(hub);
  const tmp = `${path}.spec`;
  await writeFile(tmp, JSON.stringify({ ...(await readCliampState(hub)), ...patch }));
  await rename(tmp, path);
}
