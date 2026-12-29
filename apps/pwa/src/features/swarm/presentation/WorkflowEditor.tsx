import { useId } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import type { SwarmClient } from "../application/ports.ts";
import { useWorkflowModels } from "../application/use-workflow-models.ts";
import { assignment, phases, type Step, type Target, type Workflow } from "../domain/workflow.ts";
import { tSwarm } from "../i18n.ts";

type Catalog = { hub: SwarmClient; ids: string[]; fixed: string[] };

export function preset(base: Target, learning: boolean): Workflow {
  const steps: Step[] = learning ? [
    { phase: "plan", skill: "learning-loop-project", text: tSwarm("swarm.analyse") },
    { phase: "work", skill: "write-tests", text: tSwarm("swarm.experiment") },
    { phase: "review", skill: "pr-review", text: tSwarm("swarm.verify") },
    { phase: "delivery", skill: "learning-loop-project", text: tSwarm("swarm.record") },
  ] : [{ phase: "work", skill: "", text: "" }];
  return { base, phases: {}, skills: {}, steps };
}

function Pair({ hub, ids, fixed, value, change }: Catalog & { value: Target; change: (v: Target) => void }) {
  const list = useId();
  const locked = fixed.includes(value.adapter);
  const catalog = useWorkflowModels(hub, locked ? "" : value.adapter);
  return <>
    <div class="swarm-new-row">
      <label>{tSwarm("swarm.harness")}<select value={value.adapter} onChange={e => change({ adapter: e.currentTarget.value, model: "" })}>
        {ids.map(id => <option key={id} value={id}>{id}</option>)}
      </select></label>
      <label>{tSwarm("swarm.model")}<input disabled={locked} list={list} value={value.model} placeholder={tSwarm("swarm.default_model")}
        onInput={e => change({ ...value, model: e.currentTarget.value })} /></label>
      <datalist id={list}>{catalog?.ids.map(id => <option key={id} value={id} />)}</datalist>
    </div>
    {catalog?.error && <small role="status">{tSwarm("swarm.catalog_failed")}</small>}
  </>;
}

function Override({ value, fallback, change, ...catalog }: Catalog & {
  value?: Target; fallback: Target; change: (v?: Target) => void;
}) {
  return <>
    <label class="swarm-adapter"><input type="checkbox" checked={!!value}
      onChange={() => change(value ? undefined : fallback)} />{tSwarm("swarm.custom_target")}</label>
    {value && <Pair {...catalog} value={value} change={change} />}
  </>;
}

export function WorkflowEditor({ flow, change, names, ...catalog }: Catalog & { names: string[]; flow: Workflow; change: (v: Workflow) => void }) {
  const skills = [...new Set(flow.steps.map(s => s.skill.trim()).filter(Boolean))];
  const edit = (index: number, patch: Partial<Step>) =>
    change({ ...flow, steps: flow.steps.map((s, i) => i === index ? { ...s, ...patch } : s) });
  return <section class="sw-flow">
    <strong>{flow.name ?? tSwarm("swarm.workflow")}</strong>
    <datalist id="sw-skills">{names.map(name => <option key={name} value={name} />)}</datalist>
    <Pair {...catalog} value={flow.base} change={base => change({ ...flow, base })} />
    <small>{tSwarm("swarm.order")}</small>
    {skills.length > 0 && <details>
      <summary>{tSwarm("swarm.skill_roles")} · {skills.length}</summary>
      {skills.map(name => <div key={name} class="sw-rule"><b>{name}</b>
        <Override {...catalog} fallback={flow.base} value={Object.hasOwn(flow.skills, name) ? flow.skills[name] : undefined}
          change={v => change({ ...flow, skills: { ...flow.skills, [name]: v } })} />
      </div>)}
    </details>}
    {phases.map((phase, n) => <div class="sw-stage" key={phase} data-phase={phase}>
      <strong>0{n + 1} · {tSwarm(`swarm.${phase}`)}</strong>
      {flow.steps.some(s => s.phase === phase) && <Override {...catalog} fallback={flow.base} value={flow.phases[phase]}
        change={v => change({ ...flow, phases: { ...flow.phases, [phase]: v } })} />}
      {flow.steps.map((step, i) => {
        if (step.phase !== phase) return null;
        const { target, source } = assignment(flow, step);
        return <div key={i} class="sw-rule" data-testid="workflow-step">
          <label>{tSwarm("swarm.task")}<textarea rows={3} maxLength={8000} required value={step.text}
            onInput={e => edit(i, { text: e.currentTarget.value })} /></label>
          <label>{tSwarm("swarm.skill")}<input list="sw-skills" value={step.skill} maxLength={96}
            onInput={e => edit(i, { skill: e.currentTarget.value })} /></label>
          {step.skill && !names.includes(step.skill) && <small role="alert">{tSwarm("swarm.missing_skill")}</small>}
          <Override {...catalog} fallback={target} value={step.target} change={v => edit(i, { target: v })} />
          <small>{tSwarm(`swarm.${source}`)} → {target.adapter} · {target.model || tSwarm("swarm.default_model")}</small>
          <Button type="button" variant="subtle" onClick={() => change({ ...flow, steps: flow.steps.filter((_, j) => i !== j) })}>{tSwarm("swarm.remove")}</Button>
        </div>;
      })}
      <Button type="button" disabled={flow.steps.length >= 8}
        onClick={() => change({ ...flow, steps: [...flow.steps, { phase, skill: "", text: "" }] })}>＋ {tSwarm("swarm.add_task")}</Button>
    </div>)}
    <small>{tSwarm("swarm.skill_note")}</small>
  </section>;
}
