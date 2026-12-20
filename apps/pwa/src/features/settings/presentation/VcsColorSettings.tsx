import { t, type I18nKey } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { VCS_ABBREV, VCS_PROVIDER_IDS, type VcsProviderId } from "@ancientvoid/contracts";
import { DEFAULT_VCS_COLORS, normalizeHex, type Appearance } from "../domain/appearance-math.ts";
import { SettingRow } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


// Kopie aus features/vcs/domain/labels.ts (EPIC-P112 T112.65)
const VCS_LABEL_KEY: Record<VcsProviderId, I18nKey> = {
  git: "vcs.git",
  gitlab: "vcs.gitlab",
  github: "vcs.github",
  entire: "vcs.entire",
};

/** ADR-0138: dezente Farben der VCS-Kürzel — Gerätevorliebe unter Darstellung. */
export function VcsColorSettings() {
  const settingsFrame = useSettingsFrame();
  const [appearance, setState] = useState<Appearance>(settingsFrame.appearance.getAppearance());
  useEffect(() => {
    const sync = () => setState(settingsFrame.appearance.getAppearance());
    return settingsFrame.appearance.subscribeAppearance(() => sync());
  }, []);

  const setColor = (id: VcsProviderId, hex: string | null) => {
    settingsFrame.appearance.setAppearance({ ...appearance, vcsColors: { ...appearance.vcsColors, [id]: hex } });
  };

  return (
    <SettingRow label={tSettings("settings.vcs_colors")} hint={tSettings("settings.vcs_colors_hint")}>
      <div class="vcs-color-list" role="group" aria-label={tSettings("settings.vcs_colors")}>
        {VCS_PROVIDER_IDS.map((id) => {
          const current = appearance.vcsColors[id] ?? DEFAULT_VCS_COLORS[id];
          const custom = typeof appearance.vcsColors[id] === "string";
          return (
            <label class="vcs-color-row" key={id}>
              <span
                class="vcs-color-swatch"
                aria-hidden="true"
                ref={(el) => {
                  if (el) el.style.background = current;
                }}
              />
              <span class="vcs-color-name">{t(VCS_LABEL_KEY[id])}</span>
              <span class="mono dim vcs-color-abbrev">{VCS_ABBREV[id]}</span>
              <input
                type="color"
                value={current}
                aria-label={t(VCS_LABEL_KEY[id])}
                onInput={(e) => {
                  const hex = normalizeHex((e.currentTarget as HTMLInputElement).value);
                  if (hex) setColor(id, hex);
                }}
              />
              <Button disabled={!custom} onClick={() => setColor(id, null)}>
                {tSettings("settings.vcs_color_reset")}
              </Button>
            </label>
          );
        })}
      </div>
    </SettingRow>
  );
}
