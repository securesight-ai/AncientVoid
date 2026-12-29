import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import type { Swarm } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { SwarmBetaHint } from "./BetaLabel.tsx";
import { useNewSwarm } from "../application/use-new-swarm.ts";
import type { SwarmAdapterInfo, SwarmClient, SwarmProject } from "../application/ports.ts";
import { tSwarm } from "../i18n.ts";

import { useProjectCatalog } from "../application/use-workflow-models.ts";
import { preset, WorkflowEditor } from "./WorkflowEditor.tsx";
import { compileWorkflow, type Workflow } from "../domain/workflow.ts";

export function NewSwarmForm({
  hub,
  adapters,
  projects,
  onCreated,
  offline,
}: {
  hub: SwarmClient;
  adapters: SwarmAdapterInfo[];
  projects: SwarmProject[];
  onCreated: (swarm: Swarm) => void;
  offline: boolean;
}) {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [project, setProject] = useState(projects[0]?.path ?? "");
  const [selected, setSelected] = useState<string[]>([]);
  const [chosen, setCoordinatorAdapter] = useState("");
  const coordinatorAdapter = chosen || adapters.find(a => a.id === "hermes")?.id || adapters[0]?.id || "";
  const [maxParallel, setMaxParallel] = useState(2);
  /** ADR-0077 (T60.8): Modell-Allowlist — Komma-getrennt; leer = nur Adapter-Standardmodelle. */
  const [modelsText, setModelsText] = useState("");
  const { error, busy, start } = useNewSwarm(hub, onCreated);

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  };

  const [mode, setMode] = useState("coordinator");
  const [drafts, setDrafts] = useState<Record<string, Workflow>>({});
  const target = project || projects[0]?.path || "";
  const catalog = useProjectCatalog(hub, target);
  const fixed = adapters.filter(a => a.capabilities?.features.modelChoice === "none").map(a => a.id);
  const flow = drafts[mode];
  const ids = adapters.map(a => a.id).filter(id => !id.startsWith("loop:"));
  const plan = flow && compileWorkflow(flow);
  const valid = flow && plan ? plan.tasks.length > 0 && plan.tasks.every(task => ids.includes(task.adapter))
    && flow.steps.every(s => s.text.trim() && (!s.skill || catalog?.names.includes(s.skill)))
    && (!flow.name || catalog?.workflows.includes(flow.name))
    : selected.length > 0 && adapters.some(a => a.id === coordinatorAdapter);
  const blocked = busy || offline || !title.trim() || !goal.trim() || !(project || projects[0]?.path) ||
    (step > 0 && (!valid || maxParallel < 1 || maxParallel > 8));
  return (
    <form class="ui-card form-grid swarm-new" data-testid="swarm-new" onSubmit={(e) => { e.preventDefault();
      if (blocked) return;
      if (step < 2) { setStep(step + 1); return; }
      void start({ title, goal, project: target, adapters: selected, coordinatorAdapter, maxParallel, modelsText, plan }); }}>
      <h3>{tSwarm("swarm.new_swarm")}</h3>
      <div class="sw-rail">{[tSwarm("swarm.goal"), tSwarm("swarm.team"), tSwarm("swarm.launch")].map((name, i) =>
        <span key={name} aria-current={i === step ? "step" : undefined}>{name}</span>)}</div>
      {step === 0 && <>
      <SwarmBetaHint />
      <label>{tSwarm("swarm.title")} <input value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} /></label>
      <label>{t("newsession.target")} <textarea rows={3} value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} /></label>
      <label>{t("newsession.project")}
        <select value={target} onChange={(e) => { setProject(e.currentTarget.value); setMode("coordinator"); setDrafts({}); }}>
          {projects.map((p) => <option value={p.path} key={p.path}>{p.name}</option>)}
        </select>
      </label>
      </>}
      {step === 1 && <>
      <label>{tSwarm("swarm.choose")}<select value={mode} disabled={!ids.length} onChange={e => {
        const next = e.currentTarget.value;
        setMode(next);
        if (next !== "coordinator" && !drafts[next]) setDrafts({ ...drafts, [next]: { ...preset({ adapter: ids[0]!, model: "" }, next === "learning"), name: next.startsWith("file:") ? next.slice(5) : undefined } });
      }}>
        <option value="coordinator">{tSwarm("swarm.coordinator")}</option>
        <option value="learning">{tSwarm("swarm.learning")}</option>
        <option value="custom">{tSwarm("swarm.custom_plan")}</option>
        {catalog?.workflows.map(name => <option key={name} value={"file:" + name}>{name}</option>)}
      </select></label>
      {catalog?.error && <small role="alert">{tSwarm("swarm.no_catalog")}</small>}
      {flow ? <>
        <WorkflowEditor hub={hub} ids={ids} fixed={fixed} names={catalog?.names ?? []} flow={flow} change={v => setDrafts({ ...drafts, [mode]: v })} />
        {!valid && <small role="status">{tSwarm("swarm.invalid_flow")}</small>}
      </> : <>
      <fieldset>
        <legend>{tSwarm("swarm.worker_adapter")}</legend>
        {adapters.map((a) => (
          <label class="swarm-adapter">
            <input type="checkbox" checked={selected.includes(a.id)} onChange={() => toggle(a.id)} /> {a.id}
          </label>
        ))}
      </fieldset>
      <div class="swarm-new-row">
        <label>{tSwarm("swarm.coordinator")} <select value={coordinatorAdapter} onChange={e => setCoordinatorAdapter(e.currentTarget.value)}>
          {adapters.map(({ id }) => <option key={id} value={id}>{id}</option>)}
        </select></label>
      </div>
      <label>{tSwarm("swarm.allowed_models")} <input value={modelsText} placeholder={tSwarm("swarm.empty_default")} onInput={e => setModelsText(e.currentTarget.value)} /></label>
      </>}
      <label>{tSwarm("swarm.parallelism")} <input type="number" min={1} max={8} value={maxParallel} onInput={(e) => setMaxParallel(Number((e.target as HTMLInputElement).value))} /></label>
      </>}
      {step === 2 && <div class="sw-summary">
        <strong>{title}</strong><p>{goal}</p>
        <p>{target}</p>
        {plan ? <div class="sw-flow">
          <strong>{tSwarm(mode === "learning" ? "swarm.learning" : "swarm.custom_plan")} · ×{maxParallel}</strong>
          {plan.tasks.map(task => <div key={task.id} class="sw-stage">
            <strong>{task.id} · {task.adapter} / {task.model || tSwarm("swarm.default_model")}</strong>
            <small>{task.dependsOn.length ? "← " + task.dependsOn.join(", ") : ""}</small>
            <small>{task.phase && tSwarm(`swarm.${task.phase}`)}{task.skill && " / " + task.skill}</small>
            <span>{task.prompt}</span>
          </div>)}
        </div> : <>
        <p>{coordinatorAdapter} → {selected.join(", ")} · ×{maxParallel}</p>
        {modelsText.split(",").map(m => m.trim()).filter(Boolean).map(m => <span class="swarm-chip">{m}</span>)}
        </>}
      </div>}
      {step > 0 && <Button type="button" disabled={busy} onClick={() => setStep(step - 1)}>{tSwarm("swarm.back")}</Button>}
      {error && <div class="files-error" role="alert">{error}</div>}
      <Button type="submit" disabled={!!blocked} variant="primary">{step < 2 ? tSwarm("swarm.next") : tSwarm("swarm.start_swarm")}</Button>
    </form>
  );
}
