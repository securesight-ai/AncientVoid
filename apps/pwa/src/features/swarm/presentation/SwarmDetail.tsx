import { t } from "../../../shared/i18n/index.ts";
import type { Swarm } from "@ancientvoid/contracts";
import { Button, Card } from "../../../shared/ui/index.ts";
import { useSwarmFrame } from "../application/frame-context.ts";
import { label, swarmDisplay, swarmEnded } from "../domain/status.ts";
import { StatusDot } from "./StatusDot.tsx";
import { TaskCard } from "./TaskCard.tsx";
import { tSwarm } from "../i18n.ts";

interface SwarmDetailProps {
  swarm: Swarm;
  onAnswer: (gateId: string, label: string) => void;
  onCancel: () => void;
  onArchive: () => void;
  onDelete: () => void;
  busy: boolean;
  offline: boolean;
}

export function SwarmDetail({ swarm, onAnswer, onCancel, onArchive, onDelete, busy, offline }: SwarmDetailProps) {
  const swarmFrame = useSwarmFrame();
  const shell = swarmFrame.shell;
  const done = swarm.tasks.filter((task) => task.status === "done").length;
  const openGates = swarm.gates.filter((g) => !g.answeredAt);
  const progress = swarm.tasks.length === 0 ? 0 : done / swarm.tasks.length;
  return (
    <div class="swarm-detail" data-testid="swarm-detail">
      <header class="swarm-detail-head">
        <h3>{swarm.title}</h3>
        <span class="swarm-pill-wrap">
          <StatusDot {...swarmDisplay(swarm.status)} label={false} />
          <span class="status-label">{label(swarm.status)}</span>
        </span>
      </header>
      <div class="swarm-actions" data-testid="swarm-actions">
        {!swarmEnded(swarm) && swarm.gates.every((g) => g.answeredAt) && (
          <Button disabled={busy || offline} onClick={onCancel} class="swarm-cancel">{tSwarm("swarm.stop_swarm")}</Button>
        )}
        <Button disabled={busy || offline} onClick={onArchive}>{swarm.archived ? tSwarm("swarm.unarchive") : tSwarm("swarm.archive")}</Button>
        {(swarmEnded(swarm) || swarm.archived) && (
          <Button disabled={busy || offline} onClick={onDelete} class="swarm-delete">{tSwarm("swarm.delete")}</Button>
        )}
      </div>
      <p class="swarm-goal">{swarm.goal}</p>
      <p class="swarm-meta">
        {tSwarm("swarm.project_colon")} <span class="swarm-chip">{swarm.project}</span> {tSwarm("swarm.plan_frag")} {swarm.planSource === "coordinator" ? tSwarm("swarm.coordinator") : "übergeben"} {tSwarm("swarm.adapter_frag")} {swarm.frame.adapters.join(", ")} {tSwarm("swarm.parallelism_frag")} {swarm.frame.maxParallel}
        {swarm.frame.models.length > 0 && (<> {tSwarm("swarm.models_frag")} {swarm.frame.models.join(", ")}</>)}
        {swarm.coordinatorSessionId && (
          <> · <a href={shell.sessionHash(swarm.coordinatorSessionId)}>{tSwarm("swarm.coordinator_session")}</a></>
        )}
      </p>
      <div class="card-plan" data-testid="swarm-progress" role="img" aria-label={`${done} von ${swarm.tasks.length} Aufgaben erledigt`}>
        <div class="card-plan-bar"><div class="card-plan-fill" style={{ transform: `scaleX(${progress})` }} /></div>
        <span class="dim">{done}/{swarm.tasks.length} {t("session.done")}</span>
      </div>

      {openGates.length > 0 && (
        <div class="swarm-gates">
          {openGates.map((gate) => (
            <Card data-testid="swarm-gate" key={gate.id} class="swarm-gate">
              <p>{gate.question}</p>
              <div class="swarm-gate-actions">
                {gate.options.map((opt) => (
                  <Button disabled={busy || offline} key={opt.label} onClick={() => onAnswer(gate.id, opt.label)}>
                    {opt.label}
                  </Button>
                ))}
                <Button disabled={busy || offline} onClick={onCancel} class="swarm-cancel">
                  {tSwarm("swarm.stop_swarm")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {swarm.tasks.length > 0 && (
        <div class="swarm-task-cards">
          {/* Stabile Keys je Task-ID: der 3-s-Poll aktualisiert Karten an Ort und Stelle (K2, kein Flackern). */}
          {swarm.tasks.map((task) => <TaskCard key={task.id} task={task} swarmTitle={swarm.title} />)}
        </div>
      )}
      <p class="swarm-meta dim">{done}/{swarm.tasks.length} {tSwarm("swarm.tasks_done")} {swarm.deliveries.length} {tSwarm("swarm.deliveries")}</p>
    </div>
  );
}
