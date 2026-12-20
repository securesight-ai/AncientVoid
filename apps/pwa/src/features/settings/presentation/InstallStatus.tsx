import { useEffect, useState } from "preact/hooks";
import type { OrientationTarget } from "../application/ports.ts";
import { SettingRow } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


/**
 * BUG-0186: der installierte Stand ist auf dem Handy ablesbar. Wer dreht und es dreht
 * sich nichts, sieht hier in vier Zeilen, ob die App installiert läuft, welche
 * Ausrichtung ihr Fenster hat, was ihr Manifest sagt und ob ein Service Worker das
 * Manifest festhält. Der Knopf prüft nach „Worker aktualisiert“ oder nach dem
 * Neuanlegen des Startsymbols erneut.
 */
export function InstallStatus() {
  const settingsFrame = useSettingsFrame();
  const device = settingsFrame.device;
  const [lines, setLines] = useState<string[] | null>(null);
  const [check, setCheck] = useState(0);
  const [lockMsg, setLockMsg] = useState<string | null>(null);

  async function orient(target: OrientationTarget) {
    const res = await device.lockOrientation(target);
    setLockMsg(res.detail);
    await new Promise((r) => setTimeout(r, 300)); // die Ausrichtungs-Abfrage braucht einen Moment
    try {
      const status = await device.gatherDeviceStatus();
      setLines(device.deviceStatusLines(status));
      // BUG-0186: derselbe Stand geht an den Hub — die Ursache steht dort im Protokoll,
      // statt dass sie auf dem Handy abgelesen werden muss. Warten tut darauf niemand.
      void device.sendOrientationReport(res.how, res.detail, status);
    } catch {
      /* die vorigen Zeilen bleiben stehen */
    }
  }

  useEffect(() => {
    let alive = true;
    const run = () =>
      device
        .gatherDeviceStatus()
        .then((status) => {
          if (!alive) return;
          setLines(device.deviceStatusLines(status));
          // "Stand neu pruefen" ist damit auch der eine Knopf fuer die Ferndiagnose: der
          // Winkelbericht geht mit, ohne dass jemand etwas ablesen oder eintippen muss.
          void device.sendOrientationReport("nicht-versucht", "Stand neu geprueft", status);
        })
        .catch(() => alive && setLines(["Stand nicht lesbar"]));
    run();
    // Nach einem Worker-Wechsel (BUG-0186: alte Stufe hatte das Manifest einbetoniert)
    // liest sich der Stand von selbst neu — sonst stünde dort eine alte Antwort.
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    sw?.addEventListener?.("controllerchange", run);
    return () => {
      alive = false;
      sw?.removeEventListener?.("controllerchange", run);
    };
  }, [check]);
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
        <Button data-testid="install-status-refresh" onClick={() => setCheck((n) => n + 1)}>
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
