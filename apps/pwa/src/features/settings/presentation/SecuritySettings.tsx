import { SettingRow, SettingsSection } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useSecuritySettings } from "../application/use-security-settings.ts";


/** Gruppe „Sicherheit & Verbindung“: Passkey, Geräte-Token, Adresse, Projekte. */
export function SecuritySettings({ onSwitchToken }: { onSwitchToken: () => void }) {
  const { projectCount, passkey, passkeyBusy, passkeyError, registerPasskey, hasToken } = useSecuritySettings();

  return (
    <SettingsSection title={tSettings("settings.security_connection")}>
      <SettingRow label={tSettings("settings.passkey")} hint="für destruktive Freigaben (T2.5)">
        {passkey === undefined ? (
          <span class="dim">{tSettings("settings.not_configured")}</span>
        ) : passkey === true ? (
          <span class="dim">{tSettings("settings.registered")}</span>
        ) : (
          <Button  aria-busy={passkeyBusy} onClick={registerPasskey} disabled={passkeyBusy} class={passkeyBusy ? "busy" : undefined}>
            {passkeyBusy ? "lädt…" : "Passkey registrieren"}
          </Button>
        )}
      </SettingRow>
      {passkeyError && <div class="reply-error">{passkeyError}</div>}
      <SettingRow label={tSettings("settings.device_token")}>
        <span class="dim">{hasToken ? "•••• aktiv" : "kein Token"}</span>
        <Button onClick={onSwitchToken}>
          {tSettings("settings.change_device_token")}
        </Button>
      </SettingRow>
      <SettingRow label={tSettings("settings.reachable_via")}>
        <span class="mono dim">{location.host}</span>
      </SettingRow>
      <SettingRow label={tSettings("settings.project_roots")}>
        <span class="dim">{projectCount === null ? "n/a" : `${projectCount} Projekte gefunden`}</span>
      </SettingRow>
    </SettingsSection>
  );
}
