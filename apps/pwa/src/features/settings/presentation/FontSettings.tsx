import { useEffect, useState } from "preact/hooks";
import {
  clampFontScale,
  FONTS,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  FONT_SCALE_STEP,
  type FontId,
} from "../domain/appearance-math.ts";
import { SettingRow, SettingsSection } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


function useAppearance() {
  const settingsFrame = useSettingsFrame();
  const [appearance, setState] = useState(settingsFrame.appearance.getAppearance());
  useEffect(() => {
    const sync = () => setState(settingsFrame.appearance.getAppearance());
    return settingsFrame.appearance.subscribeAppearance(() => sync());
  }, []);
  return appearance;
}

/** Jeder Eintrag ist in seiner eigenen Schrift gesetzt, die Wahl wirkt sofort (Vorschau daneben). */
function FontChoices({ label, value, onPick, monoOnly }: { label: string; value: FontId; onPick: (id: FontId) => void; monoOnly?: boolean }) {
  return (
    <div class="font-choices" role="radiogroup" aria-label={label}>
      {FONTS.filter((f) => !monoOnly || f.mono).map((f) => (
        <button key={f.id} type="button" role="radio" aria-checked={f.id === value} class={`font-choice${f.id === value ? " active" : ""}`} style={{ fontFamily: f.stack }} onClick={() => onPick(f.id)}>
          <span class="font-sample" aria-hidden="true">
            {tSettings("settings.aa")}
          </span>
          <span class="font-name">{f.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Gruppe „Schrift“: Oberflächenschrift, Codeschrift (nur Festbreite) und Textgröße. */
export function FontSettings() {
  const settingsFrame = useSettingsFrame();
  const a = useAppearance();
  const pct = Math.round(a.fontScale * 100);
  return (
    <SettingsSection title={tSettings("settings.font")}>
      <p class="settings-intro dim">{tSettings("settings.ui_font_note")}</p>
      <div class="font-block">
        <span class="setting-title">{tSettings("settings.interface")}</span>
        <FontChoices label={tSettings("settings.font_ui")} value={a.fontUi} onPick={(fontUi) => settingsFrame.appearance.setAppearance({ ...a, fontUi })} />
      </div>
      <div class="font-block">
        <span class="setting-title">{tSettings("settings.code_diff")}</span>
        <FontChoices label={tSettings("settings.font_code")} value={a.fontCode} monoOnly onPick={(fontCode) => settingsFrame.appearance.setAppearance({ ...a, fontCode })} />
      </div>
      <SettingRow label={tSettings("settings.font_size")} hint="nur Text — der Zoom skaliert die ganze Oberfläche">
        <span class="scale-control">
          <Button aria-label={tSettings("settings.decrease_font")} title={tSettings("settings.decrease_font")} disabled={a.fontScale <= FONT_SCALE_MIN} onClick={() => settingsFrame.appearance.setAppearance({ ...a, fontScale: clampFontScale(a.fontScale - FONT_SCALE_STEP) })}>
            −
          </Button>
          <span class="font-scale-value mono" aria-live="polite">
            {pct} %
          </span>
          <Button aria-label={tSettings("settings.increase_font")} title={tSettings("settings.increase_font")} disabled={a.fontScale >= FONT_SCALE_MAX} onClick={() => settingsFrame.appearance.setAppearance({ ...a, fontScale: clampFontScale(a.fontScale + FONT_SCALE_STEP) })}>
            +
          </Button>
          <Button aria-label={tSettings("settings.reset_font")} disabled={a.fontScale === 1} onClick={() => settingsFrame.appearance.setAppearance({ ...a, fontScale: 1 })}>
            100 %
          </Button>
        </span>
      </SettingRow>
    </SettingsSection>
  );
}
