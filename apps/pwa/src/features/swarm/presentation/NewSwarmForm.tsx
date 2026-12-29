import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import type { Swarm } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { SwarmBetaHint, SwarmBetaLabel } from "./BetaLabel.tsx";
import { useNewSwarm } from "../application/use-new-swarm.ts";
import type { SwarmAdapterInfo, SwarmClient, SwarmProject } from "../application/ports.ts";
import { tSwarm } from "../i18n.ts";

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

  const target = project || projects[0]?.path || "";
  return (
    <form class="ui-card form-grid swarm-new" data-testid="swarm-new" onSubmit={(e) => { e.preventDefault();
      if (busy || offline) return;
      if (step < 2) { setStep(step + 1); return; }
      void start({ title, goal, project: target, adapters: selected, coordinatorAdapter, maxParallel, modelsText }); }}>
      <h3>{tSwarm("swarm.new_swarm")}</h3>
      <div class="sw-rail">{[tSwarm("swarm.goal"), tSwarm("swarm.team"), tSwarm("swarm.launch")].map((name, i) =>
        <span key={name} aria-current={i === step ? "step" : undefined}>{name}</span>)}</div>
      {step === 0 && <>
      <SwarmBetaHint />
      <label>{tSwarm("swarm.title")} <input value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} /></label>
      <label>{t("newsession.target")} <textarea rows={3} value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} /></label>
      <label>{t("newsession.project")}
        <select value={target} onChange={(e) => setProject((e.currentTarget as HTMLSelectElement).value)}>
          {projects.map((p) => <option value={p.path} key={p.path}>{p.name}</option>)}
        </select>
      </label>
      </>}
      {step === 1 && <>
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
        <label>{tSwarm("swarm.parallelism")} <input type="number" min={1} max={8} value={maxParallel} onInput={(e) => setMaxParallel(Number((e.target as HTMLInputElement).value))} /></label>
      </div>
      <label>{tSwarm("swarm.allowed_models")} <input value={modelsText} placeholder={tSwarm("swarm.empty_default")} onInput={(e) => setModelsText((e.target as HTMLInputElement).value)} /></label>
      </>}
      {step === 2 && <div class="sw-summary">
        <strong>{title}</strong><p>{goal}</p>
        <p>{target}</p>
        <p>{coordinatorAdapter} → {selected.join(", ")} · ×{maxParallel}</p>
        {modelsText.split(",").map(m => m.trim()).filter(Boolean).map(m => <span class="swarm-chip">{m}</span>)}
      </div>}
      {step > 0 && <Button type="button" disabled={busy} onClick={() => setStep(step - 1)}>{tSwarm("swarm.back")}</Button>}
      {error && <div class="files-error" role="alert">{error}</div>}
      <Button type="submit" disabled={busy || offline || !title.trim() || !goal.trim() || !target ||
        (step > 0 && (!selected.length || !adapters.some(a => a.id === coordinatorAdapter) || maxParallel < 1 || maxParallel > 8))} variant="primary">{step < 2 ? tSwarm("swarm.next") : tSwarm("swarm.start_swarm")}</Button>
    </form>
  );
}
