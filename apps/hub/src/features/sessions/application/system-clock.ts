import type { Clock } from "../domain/clock.ts";

/** Wanduhr für Composition/Runtime-Defaults (kein Domain). */
export const systemClock: Clock = {
  nowMs: () => Date.now(),
  nowIso: () => new Date().toISOString(),
};
