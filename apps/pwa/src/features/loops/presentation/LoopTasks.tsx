import type { LoopView } from "../domain/loop-view.ts";
import { tLoops } from "../i18n.ts";

/** Die Aufgaben des Laufs als aufklappbare Liste, mit der aktuellen obenauf. */
export function LoopTasks({ tasks }: { tasks: LoopView["tasks"] }) {
  const current = tasks.find((task) => task.status === "current") ?? null;
  const taskList = (
    <ul>
      {tasks.map((task) => (
        <li key={task.id} data-status={task.status} class={task.status === "current" ? "loop-task-current" : task.status === "done" ? "dim" : undefined}>
          <span aria-hidden="true">{task.status === "done" ? "✓" : task.status === "current" ? "→" : "○"}</span>{" "}
          <strong>{task.id}</strong>
          {task.text && task.text !== task.id ? ` — ${task.text}` : ""}
        </li>
      ))}
    </ul>
  );
  return tasks.length === 0 ? (
          <p class="loop-tasks loop-tasks-none" data-testid="loop-tasks">
            <strong>{tLoops("loops.tasks")}</strong> — {tLoops("loops.tasks_none")}
          </p>
        ) : (
          <details class="loop-tasks loop-tasks-list" data-testid="loop-tasks" open={tasks.length <= 12}>
            <summary>{tasks.length <= 12 ? tLoops("loops.tasks") : tLoops("loops.tasks_all", { n: tasks.length })}</summary>
            {tasks.length > 12 && current && (
              <div class="loop-task-now">
                <span aria-hidden="true">→</span> <strong>{current.id}</strong>
                {current.text !== current.id ? ` — ${current.text}` : ""}
              </div>
            )}
            {taskList}
          </details>
        );
}
