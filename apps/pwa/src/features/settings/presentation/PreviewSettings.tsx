import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { DEFAULT_APPEARANCE, isDefaultAppearance } from "../domain/appearance-math.ts";
import { StatusDot } from "./StatusDot.tsx";
import { SettingsSection } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


/**
 * Gruppe „Vorschau“: ein kleiner Chat mit den echten Klassen der Oberfläche — Akzent, Oberflächen- und
 * Codeschrift, Status-Farben —, damit jede Änderung ohne Seitenwechsel zu sehen ist.
 */
export function PreviewSettings() {
  const settingsFrame = useSettingsFrame();
  const [custom, setCustom] = useState(!isDefaultAppearance(settingsFrame.appearance.getAppearance()));
  useEffect(() => {
    const sync = () => setCustom(!isDefaultAppearance(settingsFrame.appearance.getAppearance()));
    return settingsFrame.appearance.subscribeAppearance(() => sync());
  }, []);
  return (
    <SettingsSection title={tSettings("settings.preview")} class="settings-preview">
      <div class="preview-chat" aria-hidden="true">
        <div class="event user own">
          <div class="summary prose">{tSettings("settings.du_example")}</div>
        </div>
        <p class="preview-text">
          {tSettings("settings.i_found_cause")} <code class="preview-code">{tSettings("settings.clear_timeout")}</code> {tSettings("settings.stands_after")} <strong>{tSettings("settings.await")}</strong>.
        </p>
        <pre class="preview-diff">{tSettings("settings.diff_example")}</pre>
        <div class="preview-chips">
          <StatusDot status="working" />
          <StatusDot status="waiting_approval" />
          <StatusDot status="waiting_approval" question />
          <StatusDot status="idle" unseen />
          <StatusDot status="error" />
          <StatusDot status="idle" />
          <span class="ui-button ui-button--primary preview-button">{t("session.send")}</span>
          <span class="preview-link">{tSettings("settings.link")}</span>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-label">
          <span class="setting-title">{tSettings("settings.reset_appearance")}</span>
          <span class="dim setting-hint">{tSettings("settings.accent_fonts")}</span>
        </div>
        <div class="setting-control">
          <Button disabled={!custom} onClick={() => settingsFrame.appearance.setAppearance(DEFAULT_APPEARANCE)}>
            {tSettings("settings.reset")}
          </Button>
        </div>
      </div>
    </SettingsSection>
  );
}
