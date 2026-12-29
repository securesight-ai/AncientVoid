import type { Swarm } from "@ancientvoid/contracts";
import { label, swarmPhase, taskTone } from "../domain/status.ts";
import { useSwarmFrame } from "../application/frame-context.ts";
import { tSwarm } from "../i18n.ts";

const phases = () => ({ plan: tSwarm("swarm.plan"), work: tSwarm("swarm.work"), review: tSwarm("swarm.review"), delivery: tSwarm("swarm.delivery") });

export function PhaseRail({ swarm }: { swarm: Swarm }) {
  const phase = swarmPhase(swarm);
  if (phase === "failed" || phase === "cancelled") return null;
  return <span class="sw-rail">{Object.entries(phases()).map(([id, name]) =>
    <span key={id} aria-current={id === phase ? "step" : undefined}>{name}</span>)}</span>;
}

export function Constellation({ swarm }: { swarm: Swarm }) {
  const { shell } = useSwarmFrame();
  const coordinator = swarm.frame.coordinatorAdapter;
  return <section class="sw-sky">
    <div class="sw-core">
      <svg viewBox="-54 -54 108 108" aria-hidden="true" fill="none" stroke="currentColor">
        <circle r="50" strokeDasharray="1 5" />
        <circle r="42" strokeDasharray="42 8 6 76" strokeWidth="2" />
        <path d="M0 -36 32 -18 32 18 0 36 -32 18 -32 -18Z M0 -36V36 M-32 -18 32 18 M32 -18 -32 18" opacity=".55" />
        <path d="M0 -28 24 14H-24Z M0 28 24 -14H-24Z" strokeWidth="2" />
        <path d="M0 -10 8 0 0 10 -8 0Z" fill="currentColor" />
      </svg>
      <div>
        <small>{swarm.planSource === "coordinator" ? tSwarm("swarm.coordinator") : tSwarm("swarm.given")}</small>
        <strong>{swarm.coordinatorSessionId
          ? <a href={shell.sessionHash(swarm.coordinatorSessionId)}>{coordinator || tSwarm("swarm.coordinator_session")} ↗</a>
          : coordinator || swarm.project.split("/").filter(Boolean).at(-1)}</strong>
        <span>{swarm.tasks.filter(t => t.status === "running").length} {tSwarm("swarm.active")} · {swarm.frame.maxParallel} {tSwarm("swarm.parallel_limit")}</span>
      </div>
    </div>
    {swarm.tasks.length > 0 && <div class="sw-network">
      {swarm.tasks.map(task => {
        const actor = task.dispatches.at(-1) ?? task;
        return <button key={task.id} type="button" class="sw-node" data-testid="swarm-node"
        data-tone={taskTone(task.status)} onClick={() => {
          const card = document.getElementById("sw-task-" + task.id);
          card?.focus({ preventScroll: true });
          card?.scrollIntoView({ block: "nearest" });
        }}>
        <small><b>{task.id}</b> {task.dependsOn.length > 0 && "← " + task.dependsOn.join(", ")} · {label(task.status)}</small>
        <strong>{task.title}</strong>
        <span>{actor.adapter}{actor.model && " / " + actor.model}</span>
      </button>;
      })}
    </div>}
  </section>;
}
