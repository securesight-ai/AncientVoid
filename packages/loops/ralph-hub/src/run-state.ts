import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { type DarkFeedback } from "./dark.ts";
import { readState } from "./state.ts";
import { baseSource, gitSource, lockedTasks, taskIds, type Source, workableTasks } from "./guard.ts";
import { materializeVirtualTarget } from "./virtual-target.ts";
import { epicTasks, readRequirement } from "./plan.ts";
import { s, strings, workDirOf } from "./run.ts";
import type { Run } from "./run.ts";

export const tasksFromEpic = (workdir: string, target: string, exact = false): string[] => epicTasks(workdir, target, exact).map((t) => t.id);

/** Dark: nur die Aufgaben vor der ersten `Deps=Mensch`-Sperre; der Rest „wartet auf Mensch“. */
const darkTasks = (src: Source, target: string): string[] => workableTasks(taskIds(src, target), lockedTasks(src, target));
/** Dark liest Aufgaben und Sperren vom Basis-Stand des Laufs — was der Lauf im Worktree ändert, zählt nicht. */
const baseOf = (run: Run): Source => (run.darkCursor?.baseSha ? gitSource(workDirOf(run), run.darkCursor.baseSha) : baseSource(workDirOf(run)));
export const waitingText = (run: Run): string | null => {
  const locked = lockedTasks(baseOf(run), run.target);
  return locked.length > 0 ? `wartet auf Mensch: ${locked.map((d) => `${d.task} (${d.what})`).join(", ")}` : null;
};

/** ADR-0113: State-Datei der Review-Session zum selben Ziel. */
export const reviewStateFile = (workState: string): string => workState.replace(/-state\.json$/, "-review-state.json");

/**
 * State VOR dem ersten Agenten-Turn anlegen (Deploy-Regel des Ralph-Protokolls). Die Aufgaben kommen aus
 * dem Arbeitsverzeichnis des Laufs (ADR-0141: sein Worktree), die Datei liegt, wo der Lauf sie hingestellt hat.
 */
export const seedState = (run: Run): void => {
  if (existsSync(run.stateFile)) return;
  const tasks = run.darkCursor ? darkTasks(baseOf(run), run.target) : tasksFromEpic(workDirOf(run), run.target);
  const total = tasks;
  mkdirSync(dirname(run.stateFile), { recursive: true });
  writeFileSync(run.stateFile, `${JSON.stringify(run.role === "review"
    ? { epic: run.target, review_of: run.target, status: "running", started_at: new Date().toISOString(), last_progress_at: new Date().toISOString(), tasks_done: [], tasks_total: total, current_task: total[0] ?? null, notes: ["Review gesät (ADR-0113): deterministische Endchecks laufen lassen, Fazit je Aufgabe in notes schreiben."] }
    : { epic: run.target, status: "running", started_at: new Date().toISOString(), last_progress_at: new Date().toISOString(), tasks_done: [], tasks_total: tasks, current_task: tasks[0] ?? null, notes: [] }, null, 2)}\n`);
};

/** `command` (Leerzeichen-getrennt) + Prompt → argv: {prompt} wird ersetzt, sonst angehängt. */
export const argvWithPrompt = (command: string[], prompt: string): string[] => {
  if (command.some((part) => part.includes("{prompt}"))) return command.map((part) => part.replaceAll("{prompt}", prompt));
  return [...command, prompt];
};
/** ADR-0129: im Dark-Lauf ist erst fertig, wenn jede gesäte Aufgabe erledigt gemeldet ist. */
export const tasksOpen = (run: Run): string | null => {
  const doc = readState(run.stateFile);
  if (!doc.ok) return doc.reason;
  if (doc.value.status !== "wartend") return `Arbeits-State ist ${s(doc.value.status, 40)}, nicht wartend`;
  const done = new Set(Array.isArray(doc.value.tasks_done) ? doc.value.tasks_done : []);
  const listed = Array.isArray(doc.value.tasks_total) ? doc.value.tasks_total.filter((t): t is string => typeof t === "string") : [];
  const missing = [...new Set([...(run.darkCursor?.tasks ?? []), ...listed])].filter((t) => !done.has(t));
  return missing.length > 0 ? `${missing.length} Aufgabe(n) offen: ${missing.slice(0, 5).join(", ")}` : null;
};

/** Ohne neuen Auftragstext gilt der des früheren, unfertigen Laufs am Ziel. */
export const inheritedRequirement = (run: Run): string | null => {
  const previous = run.darkCursor!.previous;
  return !run.goal?.trim() && previous && !previous.merged ? (previous.requirement ?? null) : null;
};

/** ADR-0133: Der Branch steht — Tasks und Auftrag kommen von dort, ein neuer Lauf beginnt mit frischem State. */
export const branchReady = (run: Run, continued: boolean): void => {
  const cursor = run.darkCursor!;
  // Fabric-Task: der Vertrag liegt im Worktree, wo die fs-Leser (Kriterien, Auftrag) ihn erwarten.
  materializeVirtualTarget(workDirOf(run), run.target);
  cursor.tasks = darkTasks(baseOf(run), run.target);
  const requirement = inheritedRequirement(run) ?? readRequirement(workDirOf(run), run.target, run.goal);
  if (requirement) cursor.requirement = requirement;
  const state = readState(run.stateFile);
  if (!continued || !state.ok || strings(state.value.tasks_done).length === 0) rmSync(run.stateFile, { force: true });
  seedState(run);
};

/** ADR-0133: Den Arbeits-State für einen weiteren Versuch öffnen. */
export const reopenState = (run: Run, feedback: DarkFeedback | undefined): void => {
  if (!readState(run.stateFile).ok) rmSync(run.stateFile, { force: true });
  seedState(run);
  const doc = readState(run.stateFile);
  if (!doc.ok) return;
  const total = strings(doc.value.tasks_total);
  const task = `REPAIR-${total.filter((t) => t.startsWith("REPAIR-")).length + 1}`;
  const notes = Array.isArray(doc.value.notes) ? doc.value.notes : doc.value.notes === undefined ? [] : [doc.value.notes];
  writeFileSync(run.stateFile, `${JSON.stringify({
    ...doc.value,
    status: "running",
    last_progress_at: new Date().toISOString(),
    ...(feedback ? { tasks_total: [...total, task], current_task: task, notes: [...notes, `${task} — Gate ${feedback.gate}: ${feedback.reason}`] } : {}),
  }, null, 2)}\n`);
};
