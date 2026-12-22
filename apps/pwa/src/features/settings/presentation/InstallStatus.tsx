import { SettingRow } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useInstallStatus } from "../application/use-install-status.ts";


/**
 * BUG-0186: der installierte Stand ist auf dem Handy ablesbar. Wer dreht und es dreht
 * sich nichts, sieht hier in vier Zeilen, ob die App installiert läuft, welche
 * Ausrichtung ihr Fenster hat, was ihr Manifest sagt und ob ein Service Worker das
 * Manifest festhält. Der Knopf prüft nach „Worker aktualisiert“ oder nach dem
 * Neuanlegen des Startsymbols erneut.
 */
export function InstallStatus() {
  const { lines, lockMsg, recheck, orient } = useInstallStatus();
  return (
    <SettingRow label={tSettings("settings.installed_state")} hint="Anzeigemodus, Ausrichtung, Manifest und die Worker-Stufe dahinter">
      <div class="install-status" data-testid="install-status">
        {lines === null ? (
          <span class="dim">{tSettings("settings.checked")}</span>
        ) : (
          lines.map((line) => (
            <div class="install-status__line dim" key={line}>
              {line}
            </div>
          ))
        )}
        <Button data-testid="install-status-refresh" onClick={() => recheck()}>
          {tSettings("settings.recheck")}
        </Button>
        <span class="settings-row-actions">
          <Button data-testid="install-orient-landscape" onClick={() => void orient("landscape")} class="small">
            {tSettings("settings.force_landscape")}
          </Button>
          <Button data-testid="install-orient-auto" onClick={() => void orient("any")} class="small">
            {tSettings("settings.automatic_again")}
          </Button>
        </span>
        {lockMsg !== null && (
          <div class="install-status__line" data-testid="install-orient-result">
            {lockMsg}
          </div>
        )}
      </div>
    </SettingRow>
  );
}
