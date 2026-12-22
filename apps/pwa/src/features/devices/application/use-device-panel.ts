import { useEffect, useState } from "preact/hooks";
import type { DeviceSetupStatus, DeviceStatus } from "@ancientvoid/contracts";
import { useDevicesFrame } from "./frame-context.ts";

/** Geräte-Panel: Status alle 2,5 s (nur sichtbar und online), Setup, Lease und Emulator-Aktionen; fremde Hosts werden nicht gelesen. */
export function useDevicePanel(remote: boolean) {
  const { api } = useDevicesFrame();
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [generation, setGeneration] = useState<number | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [setup, setSetup] = useState<DeviceSetupStatus | null>(null);
  const [sdkRoot, setSdkRoot] = useState("");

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
    void api.devicesStatus().then(setStatus).catch((err) => setError(err instanceof Error ? err.message : "Status nicht lesbar"));
    void api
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
  const runThenRefresh = async <T,>(fn: () => Promise<T>) => {
    await run(fn);
    void refresh();
  };

  return {
    status, setup, sdkRoot, setSdkRoot, error, setError, busy, online, generation, refresh,
    startSetup: () => void run(async () => { setSetup(await api.deviceSetupStart(sdkRoot.trim())); }),
    startEmulator: (avd: string, sessionId: string | null) => void runThenRefresh(() => api.deviceStart(avd, sessionId)),
    stopEmulator: (serial: string) => void runThenRefresh(() => api.deviceStop(serial)),
    lease: (serial: string, sessionId: string | null) => void run(async () => { const r = await api.deviceLease(serial, sessionId); setGeneration(r.generation); void refresh(); }),
    release: (serial: string, current: number) => void run(async () => { await api.deviceRelease(serial, current); setGeneration(null); void refresh(); }),
  };
}
