import { readFileSync } from "node:fs";

/** Die State-Datei des Ralph-Protokolls (Wahrheit über Fortschritt). */
export interface RalphState {
  status: string;
  paused?: boolean;
  tasks_done?: unknown;
  tasks_total?: unknown;
  current_task?: unknown;
  gate_fails?: unknown;
  notes?: unknown;
  [k: string]: unknown;
}

export const readState = (file: string): { ok: true; value: RalphState } | { ok: false; reason: string } => {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return { ok: true, value: parsed as RalphState };
    return { ok: false, reason: "State-Datei ist kein JSON-Objekt" };
  } catch (err) {
    const missing = err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT";
    return { ok: false, reason: missing ? "missing" : `State-Datei unlesbar (${err instanceof Error ? err.message.split("\n")[0] : String(err)})` };
  }
};
