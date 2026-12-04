import { epicFileOf, gitSource, guardViolations, parseAllow, scriptChanges, testHitsAfterAllow, testWeakening, type Change } from "./guard.ts";
import type { CommandResult } from "./shell.ts";

/**
 * Gates des Dark-Laufs, die aus dem Basis-Stand lesen: `.ralph-gates.json` (T105.1/A7) und die Wächter-Prüfung
 * (guard.ts) vor dem Merge. Jede Funktion liefert den Blockgrund oder `null`; der Lauf (dark.ts) wirft daraus `Blocked`.
 */
export const clip = (s: string, max = 200) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
export const firstLine = (s: string) => clip(s.trim().split("\n")[0] ?? "", 160);

/** Der volle Gate-Lauf einer Aufgabe (Unit-Tests, Lint, Typecheck, check:*). */
const TASK_GATE_TIMEOUT_MS = 1_800_000;
const TASK_GATE_TRIES = 3;

/** Was die Gates vom Lauf brauchen — dark.ts reicht es durch, damit hier kein Zyklus entsteht. */
export interface GateEnv {
  target: string;
  work: string;
  cursor: { baseSha?: string; gated?: string[]; taskFails?: Record<string, number> };
  run(argv: string[], timeoutMs?: number): Promise<CommandResult>;
  /** Wie `run`, wirft aber bei Exit ≠ 0. */
  must(argv: string[]): Promise<CommandResult>;
  save(): void;
  doneTasks(): string[];
  reopenTasks(ids: string[], note: string): void;
  note(kind: string, summary: string, payload: Record<string, unknown>): void;
}

/**
 * `.ralph-gates.json`: `{ "setup": [["npm","ci"]], "perTask": [["npm","test"], …] }` — argv-Listen, keine Shell.
 * `setup` läuft einmal vor dem Basis-Gate, `perTask` nach jeder Aufgabe (und einmal auf der Basis).
 */
function parseGates(text: string | null): { setup: string[][]; perTask: string[][] } {
  const empty = { setup: [], perTask: [] };
  if (!text) return empty;
  const list = (raw: unknown): string[][] => (Array.isArray(raw) ? raw.filter((a): a is string[] => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === "string")) : []);
  try {
    const doc = JSON.parse(text) as { setup?: unknown; perTask?: unknown };
    return { setup: list(doc.setup), perTask: list(doc.perTask) };
  } catch {
    return empty;
  }
}

const gatesAt = async (env: GateEnv, sha: string) => {
  const raw = await env.run(["git", "show", `${sha}:.ralph-gates.json`]);
  return parseGates(raw.code === 0 ? raw.stdout : null);
};

/** A7: Ist die Basis schon rot, meldet der Start das, statt dass jede Aufgabe an einem fremden Fehler scheitert. */
export async function baseGateProblem(env: GateEnv, baseSha: string): Promise<string | null> {
  const { setup, perTask } = await gatesAt(env, baseSha);
  for (const argv of [...setup, ...perTask]) {
    const result = await env.run(argv, TASK_GATE_TIMEOUT_MS);
    if (result.code !== 0) return `Basis ist schon rot (${baseSha.slice(0, 8)}): ${clip(argv.join(" "), 60)} — ${firstLine(result.stderr || result.stdout)}; erst die Basis heilen, dann starten`;
  }
  return null;
}

/**
 * T105.1: Jede neu als erledigt gemeldete Aufgabe besteht das volle Gate (aus dem Basis-Stand), bevor der Lauf
 * weitermacht. Rot: die Aufgabe ist wieder offen, der Grund steht in den notes; nach 3 Versuchen Blockgrund.
 */
export async function taskGateProblem(env: GateEnv): Promise<string | null> {
  const cursor = env.cursor;
  const fresh = env.doneTasks().filter((t) => !(cursor.gated ?? []).includes(t));
  if (fresh.length === 0 || !cursor.baseSha) return null;
  const mark = () => {
    cursor.gated = [...(cursor.gated ?? []), ...fresh];
    env.save();
  };
  const { perTask } = await gatesAt(env, cursor.baseSha);
  if (perTask.length === 0) {
    mark();
    return null;
  }
  for (const argv of perTask) {
    const result = await env.run(argv, TASK_GATE_TIMEOUT_MS);
    if (result.code === 0) continue;
    const why = `${clip(argv.join(" "), 60)} rot: ${firstLine(result.stderr || result.stdout)}`;
    const fails = { ...(cursor.taskFails ?? {}) };
    for (const t of fresh) fails[t] = (fails[t] ?? 0) + 1;
    cursor.taskFails = fails;
    env.save();
    if (fresh.some((t) => fails[t]! >= TASK_GATE_TRIES)) return `Gate je Aufgabe ${fresh.join(", ")} nach ${TASK_GATE_TRIES} Versuchen rot — ${why}`;
    env.reopenTasks(fresh, `${fresh.join(", ")} — Gate je Aufgabe: ${why}. Aufgabe ist wieder offen; erst beheben, dann erneut als erledigt melden.`);
    env.note("loop.info", `ralph-hub dark: Gate je Aufgabe rot (${fresh.join(", ")}): ${why}`, { source: "ralph-hub", epic: env.target, mode: "dark", tasks: fresh });
    return null;
  }
  mark();
  env.note("loop.info", `ralph-hub dark: Gate je Aufgabe grün (${fresh.join(", ")})`, { source: "ralph-hub", epic: env.target, mode: "dark", tasks: fresh });
  return null;
}

const listed = (hits: readonly string[], max: number) => `${hits.slice(0, 5).map((h) => clip(h, max)).join(", ")}${hits.length > 5 ? ` +${hits.length - 5}` : ""}`;

/**
 * Wächter-Dateien (guard.ts): Prüfskripte, Allowlist, Regeln, ADR-Status, Review-/Dark-Code, `package.json`-Prüfskripte
 * und die Epic-Datei des Ziels ändert kein Lauf; bestehende Tests werden nicht schwächer. Ausnahmen stehen im Basis-Stand.
 * `range` ist `origin/<Basis>`; der Diff läuft von dort bis `head`.
 */
export async function guardProblem(env: GateEnv, range: string, base: string, head: string): Promise<string | null> {
  const raw = await env.must(["git", "diff", "--name-status", "--no-renames", "-z", `${range}...${head}`]);
  const parts = raw.stdout.split("\0").filter(Boolean);
  const changes: Change[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) changes.push({ status: parts[i]![0]!, path: parts[i + 1]! });
  const allowText = await env.run(["git", "show", `${base}:.ralph-guard-allow.json`]);
  const allow = parseAllow(allowText.code === 0 ? allowText.stdout : null);
  const hits = guardViolations(changes, env.target, allow, epicFileOf(gitSource(env.work, base), env.target));
  const testDiff = await env.must(["git", "-c", "core.quotePath=false", "diff", "-U0", "--no-renames", `${range}...${head}`]);
  const weak = testHitsAfterAllow(testWeakening(testDiff.stdout, changes), env.target, allow);
  if (weak.length) return `Bestehende Tests geschwächt (${listed(weak, 90)}) — Tests wachsen, sie werden nicht gelöscht, übersprungen oder lockerer (Freigabe nur im Basis-Stand)`;
  if (changes.some((c) => c.path === "package.json")) {
    const before = await env.run(["git", "show", `${base}:package.json`]);
    const after = await env.run(["git", "show", `${head}:package.json`]);
    const changed = scriptChanges(before.code === 0 ? before.stdout : null, after.code === 0 ? after.stdout : "", (await gatesAt(env, base)).perTask);
    if (changed.length > 0 && !(allow[env.target] ?? []).includes("package.json#scripts")) hits.push(...changed.map((k) => `M package.json (Skript ${k})`));
  }
  return hits.length ? `Wächter-Dateien geändert (${listed(hits, 80)}) — das gibt nur ein Mensch frei (.ralph-guard-allow.json im Basis-Stand)` : null;
}
