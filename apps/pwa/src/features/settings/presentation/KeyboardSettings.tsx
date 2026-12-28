import { useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { useSettingsFrame } from "../application/frame-context.ts";
import { tSettings } from "../i18n.ts";
import { Segmented, SettingRow, SettingsSection, Switch } from "./parts.tsx";

/** EPIC-P128 T128.13: Gruppe „Tastatur und Sprache“. Ausgeschaltet kommen keine Hinweise, alle Kürzel wirken weiter. */
export function KeyboardSettings() {
  const { keys } = useSettingsFrame();
  const [, redraw] = useState(0);
  const [cleared, setCleared] = useState(false);
  const change = (act: () => void) => {
    act();
    redraw((n) => n + 1);
  };
  const example = keys.example();
  return (
    <SettingsSection title={tSettings("settings.keys_title")} testid="settings-keys">
      <SettingRow label={tSettings("settings.keys_learn")} hint={tSettings("settings.keys_learn_hint")}>
        <Switch label={tSettings("settings.keys_learn")} checked={keys.hintsOn()} onChange={(on) => change(() => keys.applyHints(on))} />
      </SettingRow>
      {keys.hintsOn() && example && (
        <div class="keys-example">
          <span class="dim">{tSettings("settings.keys_example")}</span>
          <span class="shortcut-pill shortcut-pill--example">
            {example.name}
            {example.key && <kbd>{example.key}</kbd>}
            {example.say && <span class="shortcut-pill-say">„{example.say}“</span>}
          </span>
        </div>
      )}
      <SettingRow label={tSettings("settings.keys_speech")} hint={tSettings("settings.keys_speech_hint")}>
        <Switch label={tSettings("settings.keys_speech")} checked={keys.speechOn()} onChange={(on) => change(() => keys.applySpeech(on))} />
      </SettingRow>
      {keys.usable() && (
        <SettingRow label={tSettings("settings.keys_badges")} hint={tSettings("settings.keys_badges_hint")}>
          <Segmented
            label={tSettings("settings.keys_badges")}
            value={keys.badges()}
            options={[
              { value: "off", label: tSettings("settings.keys_badges_off") },
              { value: "alt", label: tSettings("settings.keys_badges_alt") },
              { value: "always", label: tSettings("settings.keys_badges_always") },
            ]}
            onChange={(next) => change(() => keys.applyBadges(next))}
          />
        </SettingRow>
      )}
      <SettingRow label={tSettings("settings.keys_progress")} hint={tSettings("settings.keys_progress_hint")}>
        <Button onClick={() => { keys.reset(); setCleared(true); }}>{tSettings("settings.keys_reset")}</Button>
        {cleared && <span role="status">{tSettings("settings.keys_reset_done")}</span>}
      </SettingRow>
    </SettingsSection>
  );
}
