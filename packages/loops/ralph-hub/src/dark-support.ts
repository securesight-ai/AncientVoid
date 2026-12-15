import { join } from "node:path";
import type { LoopDarkGateName } from "@ancientvoid/contracts";
import type { DarkPhase, DarkRetry } from "./dark-types.ts";

/** Ein rotes Gate: benannt, nie still. Ohne `retry` endet der Lauf sofort. */
export class Blocked extends Error {
  readonly gate: LoopDarkGateName;
  readonly retry: DarkRetry | undefined;
  readonly log: string | undefined;
  /** ADR-0133 Nachtrag: Name der Basis, die der nächste Zug in den Branch holt. */
  readonly syncBase: string | undefined;
  constructor(gate: LoopDarkGateName, reason: string, retry?: DarkRetry, log?: string, syncBase?: string) {
    super(reason);
    this.gate = gate;
    this.retry = retry;
    this.log = log;
    this.syncBase = syncBase;
  }
}

/** Die Session wurde getrennt: kein Ergebnis, der Cursor trägt den Stand. */
export class Closed extends Error {}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Versuche für Netzbefehle, die ohne Schaden wiederholt werden dürfen. */
export const NETWORK_TRIES = 3;

/** Protokolle liegen als Datei im Laufverzeichnis — lang genug für frühe Fehler eines langen Schritts. */
export const LOG_CHARS = 1_000_000;

export const COMMAND_TIMEOUT_MS = 120_000;

/** `git push` fährt die Hooks des Projekts (hier Lint und Typecheck) mit. */
export const PUSH_TIMEOUT_MS = 600_000;

export const reviewFileName = (target: string, nonce: string): string => `${target}-review-${nonce}-state.json`;

export const mergeMarker = (runDir: string): string => join(runDir, "merge-attempt");

/** Wo gerade steht, benennt auch das Gate eines unerwarteten Fehlers. */
export const GATE_OF: Record<Exclude<DarkPhase, "done">, LoopDarkGateName> = { prepare: "verify", work: "verify", review: "review", publish: "merge", ci: "ci", merge: "merge" };
