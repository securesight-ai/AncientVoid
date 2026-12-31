import type { ChatEngineState } from "@ancientvoid/contracts";

/** Ein Eintrag aus `chat.engines.list` in `hub.config.json` (ADR-0199). */
export interface EngineConfig {
  id: string;
  label: string;
  /** Der systemd-Dienst des Menschen; sein Zustand ist der Zustand der Engine. */
  unit: string;
  /** Fester Aufruf, der umschaltet. Eine Anfrage nennt nur die Kennung, nie Teile davon. */
  start: readonly string[];
  models: Record<string, string>;
}

export interface UnitState {
  state: ChatEngineState;
  usualMs: number | null;
}

const OFF: UnitState = { state: "off", usualMs: null };

/**
 * `systemctl show -p …` für mehrere Dienste: Blöcke aus `Name=Wert`, durch Leerzeilen getrennt. Läuft noch ein Auftrag oder
 * stoppt der Dienst gerade, ist der Wechsel im Gang: Beim Umschalten stoppt erst der alte, dann startet der neue.
 */
export function parseUnits(output: string): Map<string, UnitState> {
  const units = new Map<string, UnitState>();
  for (const block of output.split(/\n\s*\n/)) {
    const field = new Map(block.split("\n").map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()] as const));
    const id = field.get("Id");
    if (!id) continue;
    const active = field.get("ActiveState");
    const moving = active === "activating" || active === "deactivating" || active === "reloading" || Number(field.get("Job") ?? 0) > 0;
    const began = Number(field.get("InactiveExitTimestampMonotonic") ?? 0);
    const ready = Number(field.get("ActiveEnterTimestampMonotonic") ?? 0);
    units.set(id, {
      state: moving ? "starting" : active === "active" ? "running" : "off",
      usualMs: began > 0 && ready > began ? Math.round((ready - began) / 1000) : null,
    });
  }
  return units;
}

export const unitOf = (units: ReadonlyMap<string, UnitState>, engine: EngineConfig): UnitState => units.get(engine.unit) ?? OFF;
