import { t } from "../../../shared/i18n/index.ts";
import { SettingRow, SettingsSection } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useInferenceSettings } from "../application/use-inference-settings.ts";


/**
 * BUG-0258: manuelle Anbindung des Inferenz-Modells (OpenAI-kompatibel, z. B.
 * Halogen auf evo-local). Runtime änderbar über den SettingsStore — URL und
 * Modell openly im Config, der Schlüssel nur als **Dateireferenz** (ADR-0011):
 * nie einen Token ins Formular, nur den Pfad zur Schlüsseldatei.
 */
export function InferenceSettings() {
  const { status, url, setUrl, model, setModel, apiKeyFile, setApiKeyFile, saving, note, save } = useInferenceSettings();

  return (
    <SettingsSection title={t("inference.settings.title")} testid="settings-inference">
      <SettingRow label={tSettings("settings.settings.url")} hint={status?.url ?? t("inference.settings.unbound")}>
        <input data-testid="inference-url" value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} placeholder={tSettings("settings.settings.url_placeholder")} />
      </SettingRow>
      <SettingRow label={tSettings("settings.settings.model")} hint={status?.model ?? "—"}>
        <input data-testid="inference-model" value={model} onInput={(e) => setModel((e.target as HTMLInputElement).value)} placeholder={tSettings("settings.settings.model_placeholder")} />
      </SettingRow>
      <SettingRow label={tSettings("settings.settings.keyfile")}>
        <input data-testid="inference-keyfile" value={apiKeyFile} onInput={(e) => setApiKeyFile((e.target as HTMLInputElement).value)} placeholder={tSettings("settings.settings.keyfile_placeholder")} />
      </SettingRow>
      {status?.probe && (
        <p role="status" data-testid="inference-probe" class={status.probe.ok ? "ok" : "err"}>
          {status.probe.ok ? tSettings("settings.settings.probe_ok", { model: status.model ?? "" }) : tSettings("settings.settings.probe_fail", { detail: status.probe.detail ?? "" })}
        </p>
      )}
      {note && <p role="status">{note}</p>}
      <Button onClick={save} disabled={saving} data-testid="inference-save">{tSettings("settings.settings.save")}</Button>
    </SettingsSection>
  );
}
