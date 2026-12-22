import { useEffect, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useAutomationsFrame } from "../application/frame-context.ts";
import { useAutomationsActions } from "../application/use-automations-actions.ts";
import { tAutomations } from "../i18n.ts";

export function TempSessionCard({ adapters, projects, disabled }: { adapters: { id: string }[]; projects: { path: string }[]; disabled: boolean }) {
  const hub = useAutomationsActions();
  const automationsFrame = useAutomationsFrame();
  const [harness, setHarness] = useState("");
  const [project, setProject] = useState("");
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Die Adapterliste kommt async — der erste Eintrag setzt den Startwert, kein geratener Fallback (BUG-0096-Muster).
    if (!harness && adapters.length > 0) setHarness(adapters[0]!.id);
  }, [adapters, harness]);
  const start = async () => {
    setError("");
    if (disabled || !navigator.onLine) { setError("Offline — Session-Start ist gesperrt."); return; }
    if (!harness || !project.trim() || !prompt.trim()) { setError("Harness, Projekt und Prompt sind Pflicht."); return; }
    setBusy(true);
    try {
      const record = await hub.createSession({ adapter: harness, project: project.trim(), prompt });
      location.hash = automationsFrame.shell.sessionHash(record.id, automationsFrame.shell.remoteHost(record.hostId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Session-Start fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  return <form class="automation-form automation-tempsession" data-testid="automation-tempsession" onSubmit={(e) => { e.preventDefault(); void start(); }}>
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
