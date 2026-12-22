import { useEffect, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useTempSession } from "../application/use-temp-session.ts";
import { tAutomations } from "../i18n.ts";

export function TempSessionCard({ adapters, projects, disabled }: { adapters: { id: string }[]; projects: { path: string }[]; disabled: boolean }) {
  const [harness, setHarness] = useState("");
  const [project, setProject] = useState("");
  const [prompt, setPrompt] = useState("");
  const { error, busy, start } = useTempSession(disabled);
  useEffect(() => {
    // Die Adapterliste kommt async — der erste Eintrag setzt den Startwert, kein geratener Fallback (BUG-0096-Muster).
    if (!harness && adapters.length > 0) setHarness(adapters[0]!.id);
  }, [adapters, harness]);
  return <form class="automation-form automation-tempsession" data-testid="automation-tempsession" onSubmit={(e) => { e.preventDefault(); void start({ harness, project, prompt }); }}>
    {error && <div class="files-error" role="alert">{error}</div>}
    <div class="form-grid">
      <label>{t("status.harness")}
        <input list="tempsession-adapters" value={harness} onInput={(e) => setHarness(e.currentTarget.value)} placeholder={tAutomations("automations.dummy")} required />
      </label>
      <datalist id="tempsession-adapters">{adapters.map((a) => <option key={a.id} value={a.id} />)}</datalist>
    </div>
    <label>{t("newsession.project")}
      <input list="tempsession-projects" value={project} onInput={(e) => setProject(e.currentTarget.value)} placeholder={tAutomations("automations.path_to_repo")} required />
    </label>
    <datalist id="tempsession-projects">{projects.map((p) => <option key={p.path} value={p.path} />)}</datalist>
    <label>{tAutomations("automations.prompt")}
      <textarea rows={3} value={prompt} onInput={(e) => setPrompt(e.currentTarget.value)} placeholder={tAutomations("automations.what_session_should")} required />
    </label>
    <div class="automation-form-actions">
      <Button type="submit" disabled={busy || disabled}>{tAutomations("automations.start_session")}</Button>
    </div>
  </form>;
}
