import { useEffect, useState } from "preact/hooks";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "./frame-context.ts";

/** Laden und Speichern der Verdichtungs-Einstellung; die Anzeige kennt nur Zustand und `save`. */
export function useCompactionSetting() {
  const settingsFrame = useSettingsFrame();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    settingsFrame.api.compactionSettings()
      .then((settings) => setEnabled(settings.enabled))
      .catch(() => setError(tSettings("settings.settings_unreachable")));
  }, []);

  async function save(next: boolean) {
    setSaving(true);
    setError(null);
    try {
      setEnabled((await settingsFrame.api.setCompactionSettings({ enabled: next })).enabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : tSettings("settings.settings_unreachable"));
    } finally {
      setSaving(false);
    }
  }

  return { enabled, saving, error, save };
}
