import type { FormatterView } from "@ancientvoid/contracts";
import { Button, Select, Switch } from "../../../shared/ui/index.ts";
import { useFormatters } from "../application/use-formatters.ts";
import { tSettings } from "../i18n.ts";
import { SettingRow, SettingsSection } from "./parts.tsx";

type Language = FormatterView["languages"][number];
const nameOf = (id: string) => (id === "builtin" ? tSettings("settings.formatter_builtin") : id);

/** Was auf dem Hub gilt; ein Projekt mit eigenem Werkzeug braucht davon nichts. */
function hint({ choice, tools }: Language): string {
  if (choice === "off") return tSettings("settings.formatter_off_hint");
  const wanted = tools.filter((tool) => choice === "auto" || tool.id === choice);
  const ready = wanted.find((tool) => tool.path !== null || tool.install === null);
  if (ready) return tSettings("settings.formatter_ready", { tool: nameOf(ready.id) });
  // Beim Installieren das verbreitetste nennen: es steht in der Liste hinten bei Web-Dateien, vorn bei Python.
  const missing = wanted.find((tool) => tool.id === "prettier") ?? wanted[0];
  return missing ? tSettings("settings.formatter_missing", { tool: missing.id, command: missing.install ?? "" }) : "";
}

export function FormatterSettings() {
  const { view, saving, error, choose, setOnSave, refresh } = useFormatters();
  const onSave = tSettings("settings.formatter_on_save");
  return (
    <SettingsSection title={tSettings("settings.formatters")} testid="formatter-settings">
      <div class="dim settings-intro">{tSettings("settings.formatters_note")}</div>
      {error && <div class="reply-error" role="alert">{error}</div>}
      {view && (
        <>
          <SettingRow label={onSave} hint={tSettings("settings.formatter_on_save_note")}>
            <Switch checked={view.onSave} label={onSave} disabled={saving} onChange={setOnSave} />
          </SettingRow>
          {view.languages.map((language) => (
            <SettingRow key={language.id} label={language.label} hint={hint(language)}>
              <Select
                label={language.label}
                hideLabel
                value={language.choice}
                disabled={saving}
                options={[
                  { value: "auto", label: tSettings("settings.formatter_auto") },
                  ...language.tools.map((tool) => ({ value: tool.id, label: nameOf(tool.id) })),
                  { value: "off", label: tSettings("settings.formatter_off") },
                ]}
                onChange={(choice) => choose(language.id, choice)}
              />
            </SettingRow>
          ))}
        </>
      )}
      <Button disabled={saving} onClick={refresh}>{tSettings("settings.formatter_refresh")}</Button>
    </SettingsSection>
  );
}
