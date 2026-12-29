import type { Swarm } from "@ancientvoid/contracts";
import { useSwarmFrame } from "../application/frame-context.ts";
import { label, swarmDisplay, taskTone } from "../domain/status.ts";
import { StatusDot } from "./StatusDot.tsx";
import { tSwarm } from "../i18n.ts";

export function TaskCard({ task, swarmTitle }: { task: Swarm["tasks"][number]; swarmTitle: string }) {
  const swarmFrame = useSwarmFrame();
  const current = task.dispatches[task.dispatches.length - 1];
  const disp = swarmDisplay(task.status);
  const shell = swarmFrame.shell;
  return (
    <div tabIndex={-1} id={"sw-task-" + task.id} class={`card swarm-task-card st-${taskTone(task.status)}`} data-testid="swarm-task-card" data-task={task.id}>
      <div class="row">
        <strong class="session-title">{task.title}</strong>
        <StatusDot {...disp} label={false} />
      </div>
      <p class="session-where dim">
        <span class="swarm-chip">{task.id}</span> {task.adapter}{task.model ? ` · ${task.model}` : " · Standardmodell"}
        {current && <> {tSwarm("swarm.attempt_frag")} {current.generation} ({label(current.status)})</>}
      </p>
      {task.dependsOn.length > 0 && <p class="session-where dim">{tSwarm("swarm.depends_on")} {task.dependsOn.join(" → ")}</p>}
      <p class="session-where dim">{label(task.status)}{task.result ? ` · ${task.result.bytes} Bytes` : ""}</p>
      {task.result && (
        <div class="swarm-result">
          <pre>{task.result.text.slice(0, 400)}{task.result.text.length > 400 ? "…" : ""}</pre>
          {task.result.blobRef && <p class="swarm-blob dim">{tSwarm("swarm.result_blob")} {task.result.blobRef}</p>}
        </div>
      )}
      {task.dispatches.length > 1 && <details>
        <summary>{tSwarm("swarm.previous")} · {task.dispatches.length - 1}</summary>
        {task.dispatches.slice(0, -1).map(d => <p key={d.id}>
          <a href={shell.sessionHash(d.sessionId)}>#{d.generation} · {d.adapter} {d.model} ↗</a>
          {" · "}{label(d.status)} · <time dateTime={d.startedAt}>{new Date(d.startedAt).toLocaleString()}</time>
        </p>)}
      </details>}
      {current && (
        <div class="swarm-task-card-actions">
          <a class="link-btn row-action" href={shell.sessionHash(current.sessionId)} title={current.sessionId}>{tSwarm("swarm.session_arrow")}</a>
        </div>
      )}
      <span class="sr-only">{swarmTitle}</span>
    </div>
  );
}
