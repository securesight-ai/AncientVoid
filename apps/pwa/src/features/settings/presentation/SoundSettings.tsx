import { useState } from "preact/hooks";
import type { SoundCategory, SoundSettingsState } from "../application/ports.ts";
import { Select, Switch } from "../../../shared/ui/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import { SettingRow, SettingsSection } from "./parts.tsx";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


/**
 * EPIC-P65 T65.3: Einstellungen-Section „Töne“ — Master, je Kategorie an/aus,
 * Variantenauswahl mit Vorschau, Lautstärke. Persistiert lokal
 * (ancientvoid.sounds), offline nutzbar (K10). Der Vorschau-Knopf ist zugleich
 * die nutzende Geste, die WebAudio entsperrt (Premortem P65-1).
 */
const LABELS: Record<SoundCategory, string> = {
  error: "Fehler",
  action: "Aktion nötig",
  done: "Lauf beendet",
  info: "Info",
};

const ORDER: SoundCategory[] = ["error", "action", "done", "info"];

export function SoundSettings() {
  const settingsFrame = useSettingsFrame();
  const sound = settingsFrame.sound;
  const [settings, setSettings] = useState<SoundSettingsState>(() => sound.loadSoundSettings());

  const save = (next: SoundSettingsState) => {
    setSettings(next);
    sound.saveSoundSettings(next);
  };

  return (
    <SettingsSection title={tSettings("settings.sounds")} testid="settings-sounds">
      <SettingRow label={tSettings("settings.sounds_overall")} hint="Der Master gilt für alle Kategorien — derselbe Schalter wie am Benachrichtigungs-Panel. VoidWarden aktiv? Sounds hier abschalten.">
        <Switch label={tSettings("settings.sounds_overall")} checked={settings.master} onChange={(next) => save({ ...settings, master: next })} />
      </SettingRow>
      {ORDER.map((cat) => {
        const row = settings.categories[cat]!;
        const patch = (next: Partial<typeof row>) =>
          save({ ...settings, categories: { ...settings.categories, [cat]: { ...row, ...next } } });
        return (
          <div data-testid={`sound-cat-${cat}`}>
            <SettingRow label={LABELS[cat]}>
              <Switch label={`Ton ${LABELS[cat]}`} checked={row.enabled} onChange={(next) => patch({ enabled: next })} />
            </SettingRow>
            <SettingRow label={tSettings("settings.variant")} hint="Klick auf ▶ ist die Hörprobe — und entsperrt die Wiedergabe im Browser.">
              <Select
                label={`Variante ${LABELS[cat]}`}
                hideLabel
                value={row.variant}
                options={sound.SOUND_OPTIONS[cat].map((o) => ({ value: o.id, label: o.label }))}
                onChange={(next) => patch({ variant: next })}
                disabled={!row.enabled}
              />
            </SettingRow>
            <SettingRow label={tSettings("settings.volume")}>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(row.volume * 100)}
                disabled={!row.enabled}
                aria-label={`Lautstärke ${LABELS[cat]}`}
                onInput={(e) => patch({ volume: Number((e.currentTarget as HTMLInputElement).value) / 100 })}
              />
            </SettingRow>
            <SettingRow label={tSettings("settings.preview")}>
              <Button
                size="sm"
                onClick={() => sound.preview(cat, row.variant)}
                disabled={!row.enabled}
                aria-label={`Vorschau ${LABELS[cat]}`}
                title={`Vorschau ${LABELS[cat]}`}
              >
                ▶
              </Button>
            </SettingRow>
          </div>
        );
      })}
    </SettingsSection>
  );
}
