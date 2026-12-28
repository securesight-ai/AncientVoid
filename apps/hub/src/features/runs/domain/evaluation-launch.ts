/**
 * EPIC-P112 T112.142: die reinen Entscheidungen des Eval-Launchers. Die zod-Schemata der
 * Presets und Journale bleiben in application — domain-rein lässt kein zod hierher.
 */
import type { EvalLaunch } from "@ancientvoid/contracts";

type LaunchState = EvalLaunch["state"];

/** Exit 2 meldet der Runner, wenn nicht jeder geplante Lauf erfasst wurde; ohne Code endet nur ein Absturz. */
export function exitState(code: number | null): LaunchState {
  return code === 0 ? "finished" : code === 2 ? "partial" : "failed";
}

/** Läuft ein als „running“ journalisierter Lauf nicht mehr in diesem Hub, hat ein früherer Absturz ihn unterbrochen. */
export function journalState(state: LaunchState, series: string, active: string | null, queued?: string): LaunchState {
  if (state === "queued" && series !== queued) return "interrupted";
  return state === "running" && series !== active ? "interrupted" : state;
}

/** Journal, Log und Scratch-Ordner eines Laufs heißen nach seiner Serie. */
export function seriesName(nowMs: number, id: string): string {
  return `eval-${nowMs}-${id.slice(0, 8)}`;
}

/** Nur Loopback-http ohne Pfad, Zugangsdaten, Query und Fragment: dorthin geht das Hub-Token des Runners. */
export function isSafeOrigin(value: string): boolean {
  const url = new URL(value);
  return url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    && url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash;
}
