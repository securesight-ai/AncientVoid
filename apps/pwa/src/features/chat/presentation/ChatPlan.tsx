import { tChat } from "../i18n.ts";
import type { ChatPlan as ChatPlanView } from "../domain/plan.ts";

const MARK = { completed: "✓", in_progress: "◔", pending: "○", cancelled: "" } as const;

/** ADR-0180 — eine Zeile mit dem Fortschritt; Antippen öffnet die ganze Liste. */
export function ChatPlan({ plan }: { plan: ChatPlanView }) {
  const label = { completed: tChat("chat.plan_state_done"), in_progress: tChat("chat.plan_state_running"), pending: tChat("chat.plan_state_open"), cancelled: "" };
  return (
    <details class="chat-plan" data-testid="chat-plan" onToggle={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}>
      <summary>
        <progress class="chat-plan-bar" max={plan.total} value={plan.done} aria-hidden="true" />
        <span class="chat-plan-count">{plan.done === plan.total ? tChat("chat.plan_all_done") : tChat("chat.plan_count", { done: plan.done, total: plan.total })}</span>
        {plan.current !== null && <span class="chat-plan-now">{tChat("chat.plan_now", { title: plan.current })}</span>}
      </summary>
      <ul class="chat-plan-list">
        {plan.tasks.map((task) => (
          <li key={task.id} class={`is-${task.status}`}>
            <span class="chat-plan-mark" role="img" aria-label={label[task.status]}>{MARK[task.status]}</span>
            <span>{task.title}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
