import { useEffect, useState } from "preact/hooks";
import type { OrientationTarget } from "./ports.ts";
import { useSettingsFrame } from "./frame-context.ts";

/**
 * BUG-0186: Stand des installierten Geräts (Anzeigemodus, Ausrichtung, Manifest, Worker). Lädt beim
 * Einhängen, nach jedem `recheck()` und nach einem Worker-Wechsel; `orient` sperrt die Ausrichtung und liest neu.
 */
export function useInstallStatus() {
  const device = useSettingsFrame().device;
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

  return { lines, lockMsg, recheck: () => setCheck((n) => n + 1), orient };
}
