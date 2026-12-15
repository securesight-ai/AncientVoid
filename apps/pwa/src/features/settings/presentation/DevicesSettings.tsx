import type { ComponentChildren } from "preact";
import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { settingsUi } from "../application/frame.ts";
import { InstallStatus } from "./InstallStatus.tsx";
import { PcInput } from "./PcInput.tsx";
import { SettingRow, SettingsSection, Switch } from "./parts.tsx";
import { tSettings } from "../i18n.ts";

/** Gruppe „Geräte“: was dieses Gerät und der PC daneben dürfen. */
export function DevicesSettings({ desktop }: { desktop: ComponentChildren }) {
  const ui = settingsUi();
  const [zoom, setZoom] = useState<boolean>(ui.pinchZoomAllowed());
  return (
    <SettingsSection title={t("session.devices")}>
      <SettingRow label={tSettings("settings.pinch_zoom")} hint="Feld-Zoom bleibt aus">
        <Switch
          label={tSettings("settings.pinch_zoom")}
          checked={zoom}
          onChange={(next) => {
            ui.applyPinchZoom(next);
            setZoom(next);
          }}
        />
      </SettingRow>
      <PcInput desktop={desktop} />
      <InstallStatus />
    </SettingsSection>
  );
}
