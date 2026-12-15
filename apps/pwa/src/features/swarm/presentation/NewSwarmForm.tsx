import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import type { Swarm } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import type { SwarmAdapterInfo, SwarmClient, SwarmProject } from "../application/ports.ts";
import { tSwarm } from "../i18n.ts";

export function NewSwarmForm({
  api,
  adapters,
  projects,
  onCreated,
  offline,
}: {
  api: SwarmClient;
  adapters: SwarmAdapterInfo[];
  projects: SwarmProject[];
  onCreated: (swarm: Swarm) => void;
  offline: boolean;
}) {
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [project, setProject] = useState(projects[0]?.name ?? "");
  const [selected, setSelected] = useState<string[]>([]);
  const [coordinatorAdapter, setCoordinatorAdapter] = useState("hermes");
  const [maxParallel, setMaxParallel] = useState(2);
  /** ADR-0077 (T60.8): Modell-Allowlist — Komma-getrennt; leer = nur Adapter-Standardmodelle. */
  const [modelsText, setModelsText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  };

  const start = async () => {
    setError("");
    if (!title.trim() || !goal.trim() || selected.length === 0) {
      setError("Titel, Ziel und mindestens ein Adapter sind nötig.");
      return;
    }
    const models = modelsText.split(",").map((m) => m.trim()).filter((m) => m.length > 0);
    setBusy(true);
    try {
      const swarm = await api.swarmStart({
        title: title.trim(),
        goal: goal.trim(),
        project,
        frame: {
          adapters: selected,
          coordinatorAdapter: coordinatorAdapter.trim() || null,
          models,
          maxTasks: 8,
          maxDispatchesPerTask: 2,
          maxParallel,
        },
        plan: null,
      });
      onCreated(swarm);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Start fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  /** Schrittfolge nach dem „Neue Session"-Muster (T60.5): Ziel → Projekt → Rahmen → Start. */
  return (
    <form class="ui-card form-grid swarm-new" data-testid="swarm-new" onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <h3>{tSwarm("swarm.new_swarm")}</h3>
      <label>{tSwarm("swarm.title")} <input value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} /></label>
      <label>{t("newsession.target")} <textarea rows={3} value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} /></label>
      <label>{t("newsession.project")}
        <select value={project} onChange={(e) => setProject((e.currentTarget as HTMLSelectElement).value)}>
          {projects.map((p) => <option value={p.path} key={p.path}>{p.name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>{tSwarm("swarm.worker_adapter")}</legend>
        {adapters.map((a) => (
          <label class="swarm-adapter">
            <input type="checkbox" checked={selected.includes(a.id)} onChange={() => toggle(a.id)} /> {a.id}
          </label>
        ))}
      </fieldset>
      <div class="swarm-new-row">
        <label>{tSwarm("swarm.coordinator")} <input value={coordinatorAdapter} onInput={(e) => setCoordinatorAdapter((e.target as HTMLInputElement).value)} /></label>
        <label>{tSwarm("swarm.parallelism")} <input type="number" min={1} max={8} value={maxParallel} onInput={(e) => setMaxParallel(Number((e.target as HTMLInputElement).value))} /></label>
      </div>
      <label>{tSwarm("swarm.allowed_models")} <input value={modelsText} placeholder={tSwarm("swarm.empty_default")} onInput={(e) => setModelsText((e.target as HTMLInputElement).value)} /></label>
      {error && <div class="files-error" role="alert">{error}</div>}
      <Button type="submit" disabled={busy || offline} variant="primary">{tSwarm("swarm.start_swarm")}</Button>
    </form>
  );
}
