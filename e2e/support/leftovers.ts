import { readdirSync, readFileSync, readlinkSync, realpathSync } from "node:fs";
import { sep } from "node:path";

export interface Leftover {
  pid: number;
  command: string;
}

/**
 * BUG-0494: Netz unter dem Abbau eines Test-Hubs. Was noch im Temp-Ordner des Tests arbeitet, gehört zu
 * diesem Test — etwa Befehle eines mit SIGKILL „abgestürzten“ Hubs — und wird beendet. Erkannt wird
 * nur am Arbeitsordner, nie am Namen. Ohne /proc (macOS, Windows) passiert nichts.
 */
export function killLeftovers(root: string): Leftover[] {
  let base: string;
  let entries: string[];
  try {
    base = realpathSync(root);
    entries = readdirSync("/proc");
  } catch {
    return [];
  }
  const killed: Leftover[] = [];
  for (const entry of entries) {
    const pid = Number(entry);
    if (!Number.isInteger(pid) || pid === process.pid) continue;
    try {
      const cwd = readlinkSync(`/proc/${pid}/cwd`).replace(/ \(deleted\)$/, "");
      if (cwd !== base && !cwd.startsWith(base + sep)) continue;
      const command = readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " ").trim();
      process.kill(pid, "SIGKILL");
      // Ohne Kommandozeile war der Prozess schon beim Enden — kein Testrest, den jemand suchen müsste.
      if (command) killed.push({ pid, command });
    } catch {
      // fremder Prozess (kein Zugriff) oder schon weg
    }
  }
  return killed;
}
