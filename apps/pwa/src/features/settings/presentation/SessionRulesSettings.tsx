import { PROGRESS_FILE_DEFAULT, ProgressFilePath, type ProgressFileProjects, type ProgressFileSetting, type SessionRulesView } from "@ancientvoid/contracts";
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { Button, Select } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";
import { SettingRow, SettingsSection, Switch } from "./parts.tsx";

interface Message {
  ok: boolean;
  text: string;
}

/**
 * EPIC-P114 T114.5 / ADR-0153: Wortlaut der Sitzungsregeln lesen, Fortschrittsdatei je Projekt führen.
 * Der Schalter der Regeln gehört dem Betreiber (`sessionRules.enabled`), hier ist er nur lesbar.
 * Einträge werden ausgeschaltet, nie gelöscht: Ein ausgeschalteter Eintrag bleibt gespeichert,
 * damit laufende Sessions erfahren, dass die Datei nicht mehr geführt wird.
 */
export function SessionRulesSettings() {
  const settingsFrame = useSettingsFrame();
  const [view, setView] = useState<SessionRulesView | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [addPath, setAddPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  useEffect(() => {
    settingsFrame.api.sessionRules().then(setView).catch(() => setUnreachable(true));
    settingsFrame.api
      .projects()
      .then((p) => setNames(Object.fromEntries(p.projects.map((x) => [x.path, x.name]))))
      .catch(() => setNames({}));
  }, []);

  const save = async (projects: ProgressFileProjects) => {
    // Die Regel für den Dateinamen stammt aus dem Vertrag, derselben Stelle wie im Hub.
    const broken = Object.values(projects).find((entry) => !ProgressFilePath.safeParse(entry.path).success);
    if (broken) {
      setMessage({ ok: false, text: tSettings("settings.progress_file_invalid", { path: broken.path }) });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      setView(await settingsFrame.api.saveSessionRules({ projects }));
      setMessage({ ok: true, text: tSettings("settings.session_rules_saved") });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : tSettings("settings.settings.error") });
    } finally {
      setBusy(false);
    }
  };

  if (view === null) {
    return (
      <SettingsSection title={tSettings("settings.session_rules")} testid="session-rules-settings">
        {unreachable && <div class="dim">{tSettings("settings.settings_unreachable")}</div>}
      </SettingsSection>
    );
  }

  const patch = (path: string, next: ProgressFileSetting) =>
    setView({ ...view, projects: { ...view.projects, [path]: next } });
  const add = () => {
    if (!addPath || addPath in view.projects) return;
    patch(addPath, { enabled: true, path: PROGRESS_FILE_DEFAULT });
    setAddPath("");
  };

  const label = (path: string) => names[path] ?? path;
  const candidates = Object.keys(names)
    .filter((path) => !(path in view.projects))
    .sort((a, b) => label(a).localeCompare(label(b)));
  const keep = tSettings("settings.progress_file_keep");
  const fileName = tSettings("settings.progress_file_name");

  return (
    <SettingsSection title={tSettings("settings.session_rules")} testid="session-rules-settings">
      <div class="dim settings-intro">{tSettings("settings.session_rules_note")}</div>

      <SettingRow label={tSettings("settings.session_rules_switch")} hint={tSettings("settings.session_rules_switch_hint")}>
        <span class={view.enabled ? "gemini-state ok" : "dim"} data-testid="session-rules-state">
          {view.enabled ? tSettings("settings.session_rules_on") : tSettings("settings.session_rules_off")}
        </span>
      </SettingRow>
      <ul class="session-rules-list" data-testid="session-rules-text">
        {view.rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <div class="dim">{tSettings("settings.session_rules_version", { version: view.version })}</div>

      <div class="settings-subhead" role="heading" aria-level={4}>
        {tSettings("settings.progress_file_projects")}
      </div>
      <div class="dim settings-intro">{tSettings("settings.progress_file_note")}</div>
      {view.invalid.length > 0 && (
        <div class="reply-error" role="alert" data-testid="session-rules-invalid">
          {view.invalid.includes("*")
            ? tSettings("settings.session_rules_unreadable_all")
            : tSettings("settings.session_rules_unreadable", { projects: view.invalid.join(", ") })}
        </div>
      )}
      {Object.entries(view.projects).map(([path, entry]) => (
        <Fragment key={path}>
          <SettingRow label={label(path)} hint={path}>
            <Switch checked={entry.enabled} label={`${keep} (${path})`} disabled={busy} onChange={(enabled) => patch(path, { ...entry, enabled })} />
          </SettingRow>
          <SettingRow label={fileName} hint={tSettings("settings.progress_file_name_hint")}>
            <input
              value={entry.path}
              aria-label={`${fileName} (${path})`}
              disabled={busy}
              autocapitalize="off"
              spellcheck={false}
              onInput={(e) => patch(path, { ...entry, path: (e.target as HTMLInputElement).value })}
            />
          </SettingRow>
        </Fragment>
      ))}
      {candidates.length > 0 && (
        <div class="row" style="gap: 8px">
          <Select
            label={tSettings("settings.add_project")}
            value={addPath}
            hideLabel
            options={[{ value: "", label: tSettings("settings.progress_file_choose") }, ...candidates.map((path) => ({ value: path, label: label(path) }))]}
            onChange={setAddPath}
          />
          <Button onClick={add} disabled={busy || addPath === ""}>
            {t("common.apply")}
          </Button>
        </div>
      )}
      <div class="dim">{tSettings("settings.progress_file_off_note")}</div>
      <div class="row" style="gap: 8px; align-items: center">
        <Button variant="primary" disabled={busy} onClick={() => void save(view.projects)}>
          {t("common.save")}
        </Button>
        {message?.ok && (
          <span class="gemini-state ok" role="status" data-testid="session-rules-saved">
            {message.text}
          </span>
        )}
        {message && !message.ok && (
          <span class="reply-error" role="alert">
            {message.text}
          </span>
        )}
      </div>
    </SettingsSection>
  );
}
