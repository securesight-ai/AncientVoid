import { useEffect, useState } from "preact/hooks";
import { Switch } from "../../../shared/ui/index.ts";
import { SettingRow } from "./parts.tsx";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


export function CompactionSetting() {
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

  const label = tSettings("settings.compaction");
  return (
    <>
      <SettingRow label={label} hint={tSettings("settings.compaction_note")}>
        <Switch checked={enabled === true} label={label} disabled={enabled === null || saving} onChange={(next) => void save(next)} />
      </SettingRow>
      {error && <div class="reply-error" role="alert">{error}</div>}
    </>
  );
}
