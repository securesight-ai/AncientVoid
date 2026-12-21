import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DarkRun } from "./dark.ts";
import { readState } from "./state.ts";
import { gitSource, readinessProblems } from "./guard.ts";
import { virtualTargetText } from "./virtual-target.ts";
import { composeCriteria, epicTasks, hasTargetFile, plannedCriteria, reviewCriteria } from "./plan.ts";
import { END_STATES, s, strings, workDirOf, note, save } from "./run.ts";
import type { Run, LoopEnv } from "./run.ts";
import { waitingText, tasksOpen, inheritedRequirement, branchReady, reopenState } from "./run-state.ts";

export const darkRunFor = (run: Run, fresh: boolean, env: LoopEnv): DarkRun => {
  const absolute = env.stateDirName.includes("/") ? env.stateDirName : join(run.ctx.workdir, env.stateDirName);
  const runDir = run.guardDir!;
  return new DarkRun({
    ctx: run.ctx,
    gate: run.io.dark!,
    startSession: run.io.startSession,
    project: run.project,
    target: run.target,
    command: run.command.join(" "),
    reviewTurns: Math.min(run.maxTurns, 5),
    stateDir: absolute,
    stateDirName: env.stateDirName,
    runDir,
    runId: run.ctx.sessionId,
    worktreesDir: env.worktreesDirOf(run.ctx.workdir),
    gh: env.gh,
    pollMs: env.pollMs,
    ciPollMs: env.ciPollMs,
    cursor: run.darkCursor!,
    save: () => save(run),
    closed: () => run.closed,
    note: (kind, summary, payload) => note(run.ctx, kind, summary, payload),
    readReview: (file) => {
      const doc = readState(file);
      if (!doc.ok || !END_STATES[doc.value.status]) return null;
      const notes = Array.isArray(doc.value.notes) ? doc.value.notes.join(" · ") : doc.value.notes;
      return { status: doc.value.status, ...(s(notes) ? { notes: s(notes)! } : {}), ...(doc.value.no_verdict === true ? { noVerdict: true } : {}), criteria: reviewCriteria(doc.value.criteria) };
    },
    tasksOpen: () => tasksOpen(run),
    readiness: (ref) => readinessProblems(gitSource(run.ctx.workdir, ref), run.target),
    waiting: () => waitingText(run),
    reopenTasks: (ids, note) => {
      const doc = readState(run.stateFile);
      if (!doc.ok) return;
      const notes = Array.isArray(doc.value.notes) ? doc.value.notes : doc.value.notes === undefined ? [] : [doc.value.notes];
      const done = strings(doc.value.tasks_done).filter((t) => !ids.includes(t));
      writeFileSync(run.stateFile, `${JSON.stringify({ ...doc.value, status: "running", tasks_done: done, current_task: ids[0] ?? doc.value.current_task, last_progress_at: new Date().toISOString(), notes: [...notes, note] }, null, 2)}\n`);
    },
    fresh,
    doneTasks: () => {
      const doc = readState(run.stateFile);
      return doc.ok ? strings(doc.value.tasks_done) : [];
    },
    hasAssignment: (basePaths) => Boolean(run.goal?.trim()) || inheritedRequirement(run) !== null || hasTargetFile(basePaths, run.target) || virtualTargetText(run.target) !== null,
    branchReady: (continued) => branchReady(run, continued),
    proposedCriteria: () => {
      const cursor = run.darkCursor!;
      const tasks = epicTasks(workDirOf(run), run.target, true).filter((t) => cursor.tasks.includes(t.id));
      const doc = readState(run.stateFile);
      const base = tasks.length > 0 ? tasks : plannedCriteria(doc.ok ? doc.value.acceptance : undefined);
      return composeCriteria(base, cursor.requirement ?? null);
    },
    reopen: (feedback) => reopenState(run, feedback),
    writeBrief: (nonce, criteria) => {
      mkdirSync(runDir, { recursive: true });
      writeFileSync(join(runDir, `brief-${nonce}.json`), `${JSON.stringify({ requirement: run.darkCursor!.requirement ?? null, criteria }, null, 2)}\n`);
    },
  });
};
