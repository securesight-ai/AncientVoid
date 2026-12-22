import { useEffect, useState } from "preact/hooks";
import { useDevicesFrame } from "./frame-context.ts";
import type { DevicesClient } from "./ports.ts";
import { tDevices } from "../i18n.ts";

type DeviceFrameShot = { url: string; seq: number; geometryVersion: number; width: number; height: number; at: Date };

/** Live-Bild (alle 0,7 s, nur sichtbar und online; letztes Bild bleibt offline stehen) plus Aktionen am Gerät. */
export function useDeviceView(serial: string, generation: number | null, onError: (m: string) => void) {
  const { api } = useDevicesFrame();
  const [frame, setFrame] = useState<DeviceFrameShot | null>(null);

  useEffect(() => {
    setFrame(null);
    let alive = true;
    let last: string | null = null;
    const tick = async () => {
      if (!alive || document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const f = await api.deviceFrame(serial);
        if (!alive) { if (f) URL.revokeObjectURL(f.url); return; }
        if (f) {
          if (last) URL.revokeObjectURL(last);
          last = f.url;
          setFrame({ ...f, at: new Date() });
        }
      } catch { /* nächster Tick; Offline zeigt das letzte Bild */}
    };
    void tick();
    const timer = setInterval(tick, 700);
    return () => { alive = false; clearInterval(timer); if (last) URL.revokeObjectURL(last); };
  }, [serial]);

  const act = (action: Parameters<DevicesClient["deviceAction"]>[3], geoVersion: number) => {
    if (generation === null) { onError("Zuerst die Steuerung (Lease) holen."); return; }
    void api.deviceAction(serial, generation, geoVersion, action).catch((err) => {
      const msg = err instanceof Error ? err.message : "Aktion fehlgeschlagen";
      onError(msg.includes(tDevices("devices.generation")) || msg.includes("veraltet") ? `${msg} — Bild aktualisiert sich gleich; erneut versuchen.` : msg);
    });
  };
  /** APK aus einem Anhang installieren; `onSettled` läuft nach Erfolg und Fehler. */
  const install = (attachmentId: string, onSettled: () => void) => {
    if (generation === null) return;
    void api.deviceInstall(serial, generation, attachmentId).catch((err) => onError(err instanceof Error ? err.message : "Installation fehlgeschlagen")).finally(onSettled);
  };
  return { frame, act, install };
}
