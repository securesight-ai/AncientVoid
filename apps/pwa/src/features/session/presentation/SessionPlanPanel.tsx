import { planCounts, type SessionCheckpoint, type SessionPlan, type SessionTask } from "@ancientvoid/contracts";
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import type { RunProgress } from "../domain/run-progress.ts";
import { formatMinutes } from "./run-progress-text.ts";
import { tSession } from "../i18n.ts";

const MARK: Record<SessionTask["status"], string> = { completed: "✔", in_progress: "▶", pending: "○", cancelled: "✖" };
const statusText = (status: SessionTask["status"]): string =>
  status === "completed" ? tSession("session.plan_status_completed")
  : status === "in_progress" ? tSession("session.plan_status_in_progress")
  : status === "pending" ? tSession("session.plan_status_pending")
  : tSession("session.plan_status_cancelled");

function Task({ task }: { task: SessionTask }) {
  const title = <span class={`todo-text ${task.status === "completed" ? "done" : ""}`}>{task.title}</span>;
  return (
    <li class={`todo-${task.status}`} aria-current={task.status === "in_progress" ? "step" : undefined}>
      <span class="todo-marker" role="img" aria-label={statusText(task.status)}>{MARK[task.status]}</span>
      {task.description ? (
        <details class="todo-details">
          <summary>{title}</summary>
          <p>{task.description}</p>
        </details>
      ) : title}
    </li>
  );
}

/**
 * ADR-0174: der Arbeitsplan der Session (S37). Er bleibt nach dem Zug, nach dem Neuladen und nach einem
 * Neustart stehen. Zahlen kommen nur aus den gemeldeten Aufgaben; ohne zählbare Aufgabe steht hier nichts.
 * `progress` ergänzt im laufenden Zug die Restzeit.
 */
export function SessionPlanPanel({ plan, checkpoint, progress, open, onToggle }: {
  plan: SessionPlan | null;
  checkpoint: SessionCheckpoint | null;
  progress: RunProgress | null;
  open: boolean;
  onToggle: () => void;
}) {
  const counts = plan ? planCounts(plan.tasks) : null;
  if (!plan || !counts || counts.percent === null) return null;
  const running = plan.tasks.filter((task) => task.status === "in_progress");
  const inTurn = progress !== null && progress.percent !== null;
  return (
    <section class="run-progress-wrap" aria-label={plan.title ?? tSession("session.plan_label")} data-testid="session-plan">
      <button type="button" class={`plan-head ${inTurn ? "run-progress" : ""}`} title={tSession("session.todo_list_hint")} aria-expanded={open} onClick={onToggle}>
        <div class="run-bar">
          <span style={`width: ${counts.percent}%`} />
        </div>
        <span class="plan-count">
          {open ? "▾" : "▸"} {counts.done}/{counts.total} {tSession("session.tasks")} {counts.percent} %
          {inTurn && progress.etaMs !== null ? tSession("session.eta_suffix", { eta: formatMinutes(progress.etaMs) }) : ""}
        </span>
        {!open && running.length > 0 && (
          <span class="plan-now">
            ▶ {running[0]!.title}
            {running.length > 1 ? ` ${tSession("session.plan_more_running", { n: running.length - 1 })}` : ""}
          </span>
        )}
      </button>
      {open && (
        <>
          <div class="plan-counts dim">
            {plan.title ? `${plan.title} · ` : ""}
            {tSession("session.plan_counts", { total: counts.total, done: counts.done, running: counts.running, open: counts.open, at: fmtDateTime(plan.updatedAt) })}
          </div>
          <ol class="run-todo-list">
            {plan.tasks.map((task) => <Task key={task.id} task={task} />)}
          </ol>
          {checkpoint && (
            <div class="plan-counts dim">
              {tSession("session.plan_checkpoint", { at: fmtDateTime(checkpoint.at) })}
              {checkpoint.note ? ` · ${checkpoint.note}` : ""}
            </div>
          )}
        </>
      )}
    </section>
  );
}
