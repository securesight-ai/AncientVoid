import { type RalphState } from "./state.ts";
import { progressTasks } from "./plan.ts";
import { s, count, strings, note, save, changed } from "./run.ts";
import type { Run } from "./run.ts";

export const reportProgress = (run: Run, state: RalphState) => {
  const step = s(state.current_task, 100);
  const base = {
    done: count(state.tasks_done),
    total: count(state.tasks_total),
    status: s(state.status, 40),
    step,
    turns: run.turns,
    paused: run.paused || undefined,
  };
  const labels = new Map((run.darkCursor?.criteria ?? []).map((c) => [c.id, c.text] as const));
  // K5: nach serialisierter Größe gekürzt — der EventStore lagert sonst den ganzen Fortschritt in einen Blob aus.
  const tasks = progressTasks(strings(state.tasks_total), new Set(strings(state.tasks_done)), step, labels, { source: "ralph-hub", epic: run.target, ...base });
  const payload = { ...base, ...(tasks.length > 0 ? { tasks } : {}) };
  // Eine Meldung je Übergang zu „erledigt" — nur was dieser Lauf beobachtet: beim ersten Bericht
  // (oder nach Neustart, run.last ist persistiert) wird der Stand nur baseline-t, nicht nachgemeldet.
  const doneIds = strings(state.tasks_done);
  const seen = run.last.get("progress:done");
  if (seen !== undefined) {
    const before = new Set(JSON.parse(seen) as string[]);
    for (const id of doneIds) {
      if (before.has(id)) continue;
      note(run.ctx, "loop.task_done", `Ralph: ${id} erledigt (${doneIds.length} von ${base.total ?? 0})`, {
        source: "ralph-hub",
        epic: run.target,
        task: id,
        text: (labels.get(id) ?? id).replaceAll("\n", " ").slice(0, 80),
        done: doneIds.length,
        total: base.total,
      });
    }
  }
  changed(run, "progress:done", doneIds);
  if (changed(run, "progress", payload)) {
    note(run.ctx, "loop.progress", `Ralph ${payload.status}: ${payload.done ?? 0} von ${payload.total ?? 0} (Turn ${run.turns})`, { source: "ralph-hub", epic: run.target, ...payload });
  }
};

export const finish = (run: Run, level: "1" | "2", reason: string, status: string) => {
  run.health = { state: "degraded", detail: reason };
  if (changed(run, "end", reason)) {
    note(run.ctx, "loop.notify", `ralph-hub: ${reason}`, { source: "ralph-hub", epic: run.target, status: s(status, 40), level, reason });
  }
  run.open = false;
  save(run);
};

export const darkEnded = (run: Run): void => {
  const outcome = run.darkCursor?.outcome;
  if (!outcome) return;
  // Gemeldet ist gemeldet: ein späterer Neustart wiederholt das Ergebnis nicht.
  if (changed(run, "end", outcome)) save(run);
  run.health = {
    state: "degraded",
    detail:
      outcome.result === "merged"
        ? "Dark-Lauf gemergt"
        : outcome.result === "shadowed"
          ? "Dark-Lauf shadowed (kein Merge)"
          : `Dark-Lauf blockiert am Gate ${outcome.gate}`,
  };
};
