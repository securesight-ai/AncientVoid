import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { DeviceSetupStatus, DeviceStatus } from "@ancientvoid/contracts";
import { useDevicesFrame } from "../application/frame-context.ts";
import { useDevicesActions } from "../application/use-devices-actions.ts";
import { ADB_STATE_LABEL, EMU_STATE_LABEL } from "../domain/device-model.ts";
import { projectName } from "../domain/project-name.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { CreateAvd } from "./CreateAvd.tsx";
import { DeviceSetup } from "./DeviceSetup.tsx";
import { DeviceView } from "./DeviceView.tsx";
import { Logs, Tree } from "./DeviceInspect.tsx";
import { Tests } from "./DeviceTests.tsx";
import { tDevices } from "../i18n.ts";

type Tab = "view" | "tests" | "logs" | "tree";

/**
 * EPIC-P42 (ADR-0067): Geräte-Panel. AV-eigene Emulatoren werden sichtbar gestartet/gestoppt und über eine
 * Lease mit Generation bedient; jeder Tap trägt die Geometrie-Version des angezeigten Bildes — veraltete Bilder
 * treffen nie falsche Punkte. Physische/fremde Geräte werden erklärt, aber nicht gesteuert.
 */
export function DeviceLayer({ focusedSessionId }: { focusedSessionId: string | null }) {
  const devicesFrame = useDevicesFrame();
  const [open, setOpen] = useState(false);
  // EPIC-P43: geöffnet aus „Mehr“ der Session (keine Randlasche mehr über dem Inhalt).
  useEffect(() => devicesFrame.shell.onLayerOpen(() => setOpen(true)), []);
  const session = focusedSessionId ? devicesFrame.shell.getHubStatus().sessions.find((s) => s.id === focusedSessionId) : undefined;
  return (
    <>
      {open && (
        <DevicePanel
          sessionId={focusedSessionId}
          label={session ? (session.title ?? projectName(session.project) ?? session.id.slice(0, 8)) : null}
          hostId={session?.hostId ?? null}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function DevicePanel({ sessionId, label, hostId, onClose }: { sessionId: string | null; label: string | null; hostId: string | null; onClose: () => void }) {
  const devicesFrame = useDevicesFrame();
  const devices = useDevicesActions();
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("view");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [generation, setGeneration] = useState<number | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [setup, setSetup] = useState<DeviceSetupStatus | null>(null);
  const [sdkRoot, setSdkRoot] = useState("");
  const [avdCreated, setAvdCreated] = useState<string | null>(null);
  const remote = Boolean(devicesFrame.shell.remoteHost(hostId));

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const refresh = () => {
    void devices.devicesStatus().then(setStatus).catch((err) => setError(err instanceof Error ? err.message : "Status nicht lesbar"));
    void devices
      .deviceSetupStatus()
      .then((s) => {
        setSetup(s);
        setSdkRoot((cur) => cur.trim() || s.suggestedSdkRoot);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    if (remote) return;
    void refresh();
    const timer = setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine) void refresh(); }, 2500);
    return () => clearInterval(timer);
  }, [remote]);

  const run = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setError("");
    try {
      return await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Aktion fehlgeschlagen");
      void refresh();
      return null;
    } finally {
      setBusy(false);
    }
  };

  const head = (
    <div class="browser-head">
      <strong>{tDevices("devices.android_devices")}</strong>
      <span class="dim" data-testid="device-context">
        {remote ? "andere Maschine" : "dieser Host"}{sessionId ? ` · Lease an „${label ?? sessionId.slice(0, 8)}“` : " · ohne Session (Lease/Tests brauchen eine fokussierte Session)"}
      </span>
      <Chip aria-label={tDevices("devices.devices_own_window")} title={t("session.in_own_window")} onClick={() => void devicesFrame.shell.openPopout({ kind: "device" })}>⧉</Chip>
      <Chip onClick={onClose} aria-label={tDevices("devices.devices_close")}>×</Chip>
    </div>
  );
  if (remote) return <aside class="browser-panel device-panel" data-testid="device-panel">{head}<div class="files-error" role="status">{tDevices("devices.devices_host")}</div></aside>;

  const owned = (status?.devices ?? []).filter((d) => d.owned && d.instance);
  const lease = status?.leases.find((l) => l.serial === selected) ?? null;

  const startOrStop = async <T,>(fn: () => Promise<T>) => {
    await run(fn);
    void refresh();
  };

  return (
    <aside class="browser-panel device-panel" data-testid="device-panel" aria-label={tDevices("devices.android_test_devices")}>
      {head}
      {status && !status.capabilities.ready && (
        <div class="files-error" role="alert" data-testid="device-unavailable">
          {tDevices("devices.not_ready")} {status.capabilities.reasons.join(" ") || "unbekannter Grund"}
        </div>
      )}
      {error && <div class="files-error" role="alert">{error}</div>}
      {!online && <div class="files-stale" role="status">{tDevices("devices.offline")}</div>}
      {setup && status && !status.capabilities.ready && (
        <DeviceSetup
          setup={setup}
          online={online}
          sdkRoot={sdkRoot}
          onSdkRoot={setSdkRoot}
          onStart={() => void run(async () => { setSetup(await devices.deviceSetupStart(sdkRoot.trim())); })}
        />
      )}
      {status?.capabilities.ready && (
        <details class="device-install">
          <summary class="dim">{tDevices("devices.avd_create")}</summary>
          <CreateAvd busy={busy} online={online} created={avdCreated} onCreated={(name) => { setAvdCreated(name); void refresh(); }} onError={setError} />
        </details>
      )}
      <div class="device-bar">
        <label class="dim" title={tDevices("devices.avd_home")}>
          {tDevices("devices.avd")}{" "}
          <select aria-label={tDevices("devices.avd_choose")} disabled={busy || !online} data-testid="device-avd">
            {(status?.avds ?? []).map((a) => <option key={a.name} value={a.name} disabled={!a.allowed}>{a.name}{a.lcdWidth ? ` (${a.lcdWidth}×${a.lcdHeight})` : ""}{a.allowed ? "" : " — gesperrt"}</option>)}
          </select>
        </label>
        <Button
          data-testid="device-start"
          disabled={busy || !online || (status?.avds.length ?? 0) === 0 || !status?.capabilities.ready}
          onClick={(e) => {
            const avd = ((e.currentTarget.closest(".device-bar")?.querySelector("select") as HTMLSelectElement | null)?.value ?? "").trim();
            if (avd) void startOrStop(() => devices.deviceStart(avd, sessionId));
          }}
        >
          {tDevices("devices.start_emulator")}
        </Button>
      </div>
      <ul class="device-list" data-testid="device-list">
        {(status?.devices ?? []).map((d) => (
          <li key={d.serial} class="device-row" data-testid="device-row" data-serial={d.serial}>
            <Chip  onClick={() => setSelected(d.serial)} active={selected === d.serial}>
              <span class="mono">{d.serial}</span>
            </Chip>
            <span class={`run-${d.instance?.state ?? (d.state === "device" ? "ready" : "failed")}`} data-testid="device-state">
              {d.instance ? EMU_STATE_LABEL[d.instance.state] ?? d.instance.state : ADB_STATE_LABEL[d.state] ?? d.rawState}
            </span>
            {d.instance && <span class="dim">{d.instance.avdName}</span>}
            {d.physical && <span class="dim">{tDevices("devices.physical_view")}</span>}
            {d.foreignEmulator && <span class="dim">{tDevices("devices.foreign_emulator")}</span>}
            {d.state === "unauthorized" && <span class="dim">{tDevices("devices.confirm_usb")}</span>}
            {d.owned && (
              <Chip data-testid="device-stop" disabled={busy || !online} onClick={() => void startOrStop(() => devices.deviceStop(d.serial))}>
                {tDevices("devices.quit")}
              </Chip>
            )}
          </li>
        ))}
        {(status?.devices.length ?? 0) === 0 && <li class="dim">{tDevices("devices.no_devices")}</li>}
      </ul>
      {selected && (
        <>
          <div class="device-bar">
            <span class="mono dim" data-testid="device-selected">{selected}</span>
            {generation === null ? (
              <Button
                data-testid="device-lease"
                disabled={busy || !online || !sessionId || !owned.some((d) => d.serial === selected && d.instance?.state === "ready")}
                title={sessionId ? "Steuerungslease für dieses Gerät holen" : "Zuerst eine Session fokussieren"}
                onClick={() => void run(async () => { const r = await devices.deviceLease(selected, sessionId); setGeneration(r.generation); void refresh(); })}
              >
                {tDevices("devices.get_control")}
              </Button>
            ) : (
              <>
                <span class="dim" data-testid="device-generation">{tDevices("devices.generation")} {generation}</span>
                <Chip disabled={busy || !online} onClick={() => void run(async () => { await devices.deviceRelease(selected, generation); setGeneration(null); void refresh(); })}>{t("approvals.approve")}</Chip>
              </>
            )}
            {lease && generation === null && <span class="files-stale" role="status">{tDevices("devices.held_by")}{lease.owner}“</span>}
          </div>
          <div class="browser-tabs" role="tablist">
            {(["view", "tests", "logs", "tree"] as const).map((t) => (
              <Chip key={t} role="tab" aria-selected={tab === t}  onClick={() => setTab(t)} active={tab === t}>
                {t === "view" ? "Ansicht" : t === "tests" ? "Tests" : t === "logs" ? "Logs" : "Baum"}
              </Chip>
            ))}
          </div>
          {tab === "view" && <DeviceView serial={selected} generation={generation} online={online} busy={busy} onError={setError} />}
          {tab === "tests" && <Tests serial={selected} online={online} />}
          {tab === "logs" && <Logs serial={selected} online={online} />}
          {tab === "tree" && <Tree serial={selected} online={online} />}
        </>
      )}
    </aside>
  );
}
