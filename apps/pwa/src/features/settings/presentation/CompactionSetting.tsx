import { Switch } from "../../../shared/ui/index.ts";
import { SettingRow } from "./parts.tsx";
import { tSettings } from "../i18n.ts";
import { useCompactionSetting } from "../application/use-compaction-setting.ts";


export function CompactionSetting() {
  const { enabled, saving, error, save } = useCompactionSetting();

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
