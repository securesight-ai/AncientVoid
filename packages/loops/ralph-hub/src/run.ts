import { type AdapterContext, type HealthReport, type LoopIo, type WorkerProcess } from "@ancientvoid/contracts";
import type { DarkRun} from "./dark.ts";
import { type DarkCursor } from "./dark.ts";
import { type PstackLoad } from "./pstack.ts";

/** Ziel-Schlüssel (Epic oder Bug), gleiche Form wie im Beobachter-Connector `ralph`. */
export const TARGET_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
/** Endzustände des Goal-Gate-Protokolls (wie `ralph`): „wartend“ = Gate grün, Menschen-Gate. */
export const END_STATES: Record<string, true> = { wartend: true, stopped: true, blocked: true };
export const TAIL_BYTES = 16 * 1024;
/** Hub-interne Kennungen im Review-Start (ADR-0129) — sie werden Teil von Dateipfaden. */
export const RUN_KEY = /^[A-Za-z0-9-]{1,64}$/;
/** ADR-0133: so oft startet der Wächter eine abgestürzte Schleife neu. */
export const LOOP_RESTARTS = 3;

export const s = (x: unknown, max = 200): string | undefined => (typeof x === "string" ? (x.length > max ? `${x.slice(0, max - 1)}…` : x) : undefined);
export const n = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined);
export const count = (x: unknown): number | undefined => (Array.isArray(x) ? x.length : n(x));
export const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);
export const reasonOf = (err: unknown): string => (err instanceof Error ? (err.message.split("\n")[0] ?? "") : "Fehler").slice(0, 120);
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Was der Hub über einen Neustart aufhebt (K7). */
export interface Cursor {
  turns?: unknown;
  paused?: unknown;
  last?: Record<string, string>;
  /** `false`: der Lauf ist beendet — nach einem Neustart läuft nichts mehr. */
  open?: unknown;
  review?: { sessionId?: unknown; stateFile?: unknown };
  dark?: DarkCursor & { tasks: string[] };
}

export interface Run {
  target: string;
  command: string[];
  maxTurns: number;
  stateFile: string;
  project: string;
  io: LoopIo;
  ctx: AdapterContext;
  health: HealthReport;
  paused: boolean;
  closed: boolean;
  turns: number;
  last: Map<string, string>;
  worker: WorkerProcess | null;
  tail: string;
  /** ADR-0113: agent-gesteuerte Review-Session (Rolle `review`) — null bis das Gate grün ist. */
  review: { sessionId: string; stateFile: string } | null;
  /** Rolle dieses Laufs: Arbeitslauf oder Review-Lauf (Review beendet immer ohne eigene Review). */
  role: "work" | "review";
  /** ADR-0129: Betriebsart `dark` (nur Arbeitslauf); null = `goal-gate`, unverändert. */
  dark: DarkRun | null;
  darkCursor: (DarkCursor & { tasks: string[] }) | null;
  /** Auftragstext des Laufs; nur `dark` gibt ihn als Datenblock in den Prompt. */
  goal: string | null;
  open: boolean;
  /** Die laufende Schleife; „Weiter“ wartet ihr Ende ab. */
  grinding: Promise<void>;
  /** Ein „Weiter“ ist gerade unterwegs. */
  reopening: boolean;
  /** Dark-Review: Auftrag und Kriterien, die der Arbeitslauf abgelegt hat. */
  briefFile: string | null;
  /** ADR-0129: Agenten-Züge ohne `gh` (Dark-Arbeit und ihre Review). */
  guardDir: string | null;
  reviewRange: string | null;
  /**
   * ADR-0141: wo die Agenten-Züge arbeiten — bei dark der eigene Worktree des Laufs (und der
   * seiner Review), sonst das Projekt. Epic-Datei, Bug-Datei und Prompt nennen dieses Verzeichnis.
   */
  workDir: string;
  /** ADR-0129 §7: Profil pstack — Kopie im Run-Verzeichnis oder Fehlergrund für den ersten Zug. */
  pstack: PstackLoad | null;
}

/** ADR-0141: der Stand des Laufs im Cursor ist führend (K7 — nach einem Neustart steht er wieder da). */
export const workDirOf = (run: Run): string => run.darkCursor?.workDir ?? run.workDir;

export const note = (ctx: AdapterContext, kind: string, summary: string, payload: Record<string, unknown>) =>
  ctx.emit({ type: "system", summary: summary.slice(0, 200), payload: { loop: "ralph-hub", kind, ...payload } });

export const save = (run: Run) =>
  run.io.saveCursor({ target: run.target, turns: run.turns, paused: run.paused, last: Object.fromEntries([...run.last].slice(-40)), open: run.open, ...(run.review ? { review: run.review } : {}), ...(run.darkCursor ? { dark: run.darkCursor } : {}) });

export const changed = (run: Run, key: string, value: unknown): boolean => {
  const next = JSON.stringify(value);
  if (run.last.get(key) === next) return false;
  run.last.delete(key);
  run.last.set(key, next);
  return true;
};

export const closeRun = (run: Run): void => {
  if (run.closed) return;
  run.closed = true;
  if (run.worker) void run.worker.kill("SIGTERM").catch(() => undefined);
  save(run);
};

/** Die Einstellungen eines Connectors (aus `config`), von allen Schritten der Schleife gelesen. */
export interface LoopEnv {
  stateDirName: string;
  turnTimeoutMs: number;
  pollMs: number;
  ciPollMs: number;
  heartbeatMs: number;
  gh: string;
  pstackDir: string;
  worktreesDirOf(project: string): string;
}
