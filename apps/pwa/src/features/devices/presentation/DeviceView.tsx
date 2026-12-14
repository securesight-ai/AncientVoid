import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { devicesApi } from "../application/frame.ts";
import type { DevicesClient } from "../application/ports.ts";
import { toDevicePoint } from "../domain/device-model.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";

export function DeviceView({ serial, generation, online, busy, onError }: { serial: string; generation: number | null; online: boolean; busy: boolean; onError: (m: string) => void }) {
  const [frame, setFrame] = useState<{ url: string; seq: number; geometryVersion: number; width: number; height: number; at: Date } | null>(null);
  const [typed, setTyped] = useState("");
  const [url, setUrl] = useState("");
  const [apk, setApk] = useState("");
  const img = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setFrame(null);
    let alive = true;
    let last: string | null = null;
    const tick = async () => {
      if (!alive || document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const f = await devicesApi().deviceFrame(serial);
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
    void devicesApi().deviceAction(serial, generation, geoVersion, action).catch((err) => {
      const msg = err instanceof Error ? err.message : "Aktion fehlgeschlagen";
      onError(msg.includes(t("devices.generation")) || msg.includes("veraltet") ? `${msg} — Bild aktualisiert sich gleich; erneut versuchen.` : msg);
    });
  };

  const onImageClick = (e: MouseEvent) => {
    const el = img.current;
    if (!el || !online || !frame || generation === null) return;
    const rect = el.getBoundingClientRect();
    const point = toDevicePoint({ x: e.clientX, y: e.clientY }, rect, { width: frame.width || el.naturalWidth, height: frame.height || el.naturalHeight });
    if (point) act({ type: "tap", x: point.x, y: point.y }, frame.geometryVersion);
  };

  const keys = ["back", "home", "app-switch", "enter", "del", "volume-up", "volume-down"] as const;
  return (
    <div>
      {generation === null && <div class="dim">{t("devices.view_only")}</div>}
      <div class="browser-tools">
        <Chip disabled={!online || generation === null} onClick={() => frame && act({ type: "swipe", x1: Math.round(frame.width / 2), y1: Math.round(frame.height * 0.7), x2: Math.round(frame.width / 2), y2: Math.round(frame.height * 0.3), durationMs: 300 }, frame.geometryVersion)} aria-label={t("devices.swipe_up")}>↑</Chip>
        <Chip disabled={!online || generation === null} onClick={() => frame && act({ type: "swipe", x1: Math.round(frame.width / 2), y1: Math.round(frame.height * 0.3), x2: Math.round(frame.width / 2), y2: Math.round(frame.height * 0.7), durationMs: 300 }, frame.geometryVersion)} aria-label={t("devices.swipe_down")}>↓</Chip>
        {keys.map((k) => <Chip key={k} disabled={!online || generation === null} onClick={() => frame && act({ type: "key", key: k }, frame.geometryVersion)}>{k}</Chip>)}
        <label class="dim"> {t("devices.orientation")}{" "}
          <select aria-label={t("devices.orientation")} disabled={!online || generation === null} onChange={(e) => frame && act({ type: "rotate", orientation: (e.target as HTMLSelectElement).value as "portrait" | "landscape" }, frame.geometryVersion)}>
            <option value="portrait">{t("devices.portrait")}</option>
            <option value="landscape">{t("devices.landscape")}</option>
          </select>
        </label>
      </div>
      <form class="browser-type" onSubmit={(e) => { e.preventDefault(); if (typed && frame) { act({ type: "text", text: typed }, frame.geometryVersion); setTyped(""); } }}>
        <input aria-label={t("devices.type_on_device")} placeholder={t("devices.ascii_type")} value={typed} disabled={!online || busy || generation === null} maxLength={500} onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
        <Button type="submit" disabled={!online || !typed || generation === null}>{t("devices.tap")}</Button>
      </form>
      <form class="browser-url" onSubmit={(e) => { e.preventDefault(); if (url && frame) { act({ type: "openUrl", url }, frame.geometryVersion); setUrl(""); } }}>
        <input aria-label={t("devices.open_url_emulator")} placeholder={t("devices.host_loopback")} value={url} disabled={!online || generation === null} maxLength={2048} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
        <Button type="submit" disabled={!online || !url || generation === null}>{t("devices.open")}</Button>
      </form>
      <details class="device-install">
        <summary class="dim">{t("devices.install_apk")}</summary>
        <form class="browser-type" onSubmit={(e) => { e.preventDefault(); if (apk && generation !== null) void devicesApi().deviceInstall(serial, generation, apk.trim()).catch((err) => onError(err instanceof Error ? err.message : "Installation fehlgeschlagen")).finally(() => setApk("")); }}>
          <input aria-label={t("devices.attachment_id")} placeholder={t("devices.attachment_id_session")} value={apk} disabled={!online || generation === null} maxLength={64} onInput={(e) => setApk((e.target as HTMLInputElement).value)} />
          <Button type="submit" disabled={!online || !apk || generation === null}>{t("devices.install")}</Button>
        </form>
        <div class="dim">{t("devices.referenced_only")}</div>
      </details>
      {frame ? (
        <img
          ref={img}
          class="browser-frame device-frame"
          data-testid="device-frame"
          src={frame.url}
          alt={`Gerätebild ${serial}`}
          onClick={onImageClick}
          draggable={false}
        />
      ) : (
        <div class="ui-empty" data-testid="device-noframe">{t("devices.no_image")}</div>
      )}
      {frame && <div class="dim" data-testid="device-frame-time">{t("devices.as_of")} {frame.at.toLocaleTimeString("de-DE")} {t("devices.seq_frag")} {frame.seq} {t("devices.geometry_frag")} {frame.geometryVersion} · {frame.width}×{frame.height}{t("devices.px")}</div>}
    </div>
  );
}
