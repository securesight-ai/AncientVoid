import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { parseUnits, type UnitState } from "../domain/engines.ts";

const run = promisify(execFile);
const PROPERTIES = "Id,ActiveState,Job,InactiveExitTimestampMonotonic,ActiveEnterTimestampMonotonic";

export interface EngineHost {
  units(names: readonly string[]): Promise<Map<string, UnitState>>;
  /** Löst auf, wenn der Befehl den Auftrag angenommen hat; wirft mit seinem Grund. */
  start(argv: readonly string[]): Promise<void>;
}

/** Die Dienste des angemeldeten Menschen. Ohne systemd wirft `units`, der Aufrufer meldet dann „aus“. */
export const systemdHost: EngineHost = {
  units: async (names) => parseUnits((await run("systemctl", ["--user", "show", "-p", PROPERTIES, "--", ...names], { timeout: 5_000 })).stdout),
  // Ohne Shell und mit fester Argumentliste. Der Befehl gibt nur den Auftrag ab; die Engine gehört systemd, nicht dem Hub.
  start: (argv) =>
    new Promise((resolve, reject) => {
      const child = spawn(argv[0]!, argv.slice(1), { stdio: ["ignore", "ignore", "pipe"], timeout: 20_000 });
      let said = "";
      child.stderr.on("data", (chunk: Buffer) => { said = (said + chunk.toString("utf8")).slice(-300); });
      child.on("error", reject);
      child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(said.trim() || `Exit-Code ${code}`))));
    }),
};
