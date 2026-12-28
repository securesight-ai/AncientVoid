import { useEffect, useState } from "preact/hooks";
import type { ThemeChoice } from "../domain/appearance-math.ts";
import { AccentSetting } from "./AccentPicker.tsx";
import { LanguageSettingRow } from "./LanguageSettings.tsx";
import { VcsColorSettings } from "./VcsColorSettings.tsx";
import { SettingRow, SettingsSection, Segmented, Switch } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


/** Gruppe „Darstellung“: Theme, Zoom, Bewegung. Akzent und Schrift kommen mit T34.5/T34.6 hierher. */
export function AppearanceSettings() {
  const settingsFrame = useSettingsFrame();
  const ui = settingsFrame.ui;
  const [theme, setThemeState] = useState<ThemeChoice>(settingsFrame.theme.getThemePreference());
  useEffect(() => {
    const sync = () => setThemeState(settingsFrame.theme.getThemePreference());
    const storage = (e: StorageEvent) => { if (e.key === settingsFrame.theme.THEME_KEY || e.key === null) sync(); };
    const offTheme = settingsFrame.theme.subscribeTheme(() => sync());
    window.addEventListener("storage", storage);
    return () => { offTheme(); window.removeEventListener("storage", storage); };
  }, []);
  // EPIC-P20: the scale changes from the keyboard and wheel too — follow it.
  const [scale, setScaleState] = useState<number>(ui.getScale());
  const [motion, setMotion] = useState<boolean>(ui.ctxMotionOn());
  const [hints, setHints] = useState<boolean>(ui.shortcutHintsOn());
  // EPIC-P86 T86.1: Tiefenebene (Fensterflug), eigener Schalter.
  const [depth3d, setDepth3d] = useState<boolean>(ui.depth3dOn());
  const [, repaint] = useState(0);
  useEffect(() => ui.subscribeBackdrop(() => repaint((n) => n + 1)), []);
  useEffect(() => ui.subscribeScale((next) => setScaleState(next)), []);
  useEffect(() => ui.subscribeDepth3d((on) => setDepth3d(on)), []);

  return (
    <SettingsSection title={tSettings("settings.appearance")}>
      <SettingRow label={tSettings("settings.look")}>
        <Segmented
          label={tSettings("settings.look")}
          value={theme}
          options={[
            { value: "auto", label: "System" },
            { value: "dark", label: "Dunkel" },
            { value: "light", label: "Hell" },
          ]}
          onChange={(next) => {
            settingsFrame.theme.applyThemePreference(next);
            setThemeState(next);
          }}
        />
      </SettingRow>
      <AccentSetting />
      <VcsColorSettings />
      <SettingRow label={tSettings("settings.ui_zoom")} hint="Strg + Mausrad, Strg + / − , Strg + 0 — 50 % bis 200 %">
        <span class="scale-control">
          <Button aria-label={tSettings("settings.smaller")} title={tSettings("settings.smaller")} disabled={scale <= ui.SCALE_MIN} onClick={() => ui.setScale(scale - ui.SCALE_STEP)}>
            −
          </Button>
          <span class="scale-value mono" aria-live="polite">
            {Math.round(scale * 100)} %
          </span>
          <Button aria-label={tSettings("settings.larger")} title={tSettings("settings.larger")} disabled={scale >= ui.SCALE_MAX} onClick={() => ui.setScale(scale + ui.SCALE_STEP)}>
            +
          </Button>
          <Button disabled={scale === 1} onClick={() => ui.setScale(1)}>
            100 %
          </Button>
        </span>
      </SettingRow>
      <SettingRow label={tSettings("settings.motion")} hint="Atmen, Schimmer, Ruf und Übergänge; „Bewegung reduzieren“ des Systems schaltet sie immer ab">
        <Switch
          label={tSettings("settings.motion")}
          checked={motion}
          onChange={(next) => {
            ui.applyCtxMotion(next);
            setMotion(next);
          }}
        />
      </SettingRow>
      {/* EPIC-P86 T86.1: Tiefenebene — Lichtkanten, Schatten, Unschärfe der Hinterlegung (kein Zoom). */}
      <SettingRow label={tSettings("settings.depth3d")} hint={tSettings("settings.depth_hint")}>
        <Switch
          label={tSettings("settings.depth3d")}
          checked={depth3d}
          onChange={(next) => {
            ui.applyDepth3d(next);
            setDepth3d(next);
          }}
        />
      </SettingRow>
      {/* EPIC-P128 T128.15: beide Ebenen hinter der App, einzeln abschaltbar. */}
      <SettingRow label={tSettings("settings.bg_cube")} hint={tSettings("settings.bg_cube_hint")}>
        <Switch label={tSettings("settings.bg_cube")} checked={ui.backdropOn("cube")} onChange={(next) => ui.applyBackdrop("cube", next)} />
      </SettingRow>
      <SettingRow label={tSettings("settings.bg_gradient")} hint={tSettings("settings.bg_gradient_hint")}>
        <Switch label={tSettings("settings.bg_gradient")} checked={ui.backdropOn("gradient")} onChange={(next) => ui.applyBackdrop("gradient", next)} />
      </SettingRow>
      {/* EPIC-P51 T51.8: Klick-Hinweise auf vorhandene Kürzel — Standard an (Lernphase). */}
      <SettingRow label={tSettings("settings.shortcut_hints")} hint="Klick auf eine Aktion mit Kürzel zeigt kurz die Kombination unten an">
        <Switch
          label={tSettings("settings.shortcut_hints")}
          checked={hints}
          onChange={(next) => {
            ui.applyShortcutHints(next);
            setHints(next);
          }}
        />
      </SettingRow>
      <LanguageSettingRow />
    </SettingsSection>
  );
}
