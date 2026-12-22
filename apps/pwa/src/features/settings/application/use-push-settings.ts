import { useEffect, useState } from "preact/hooks";
import { useSettingsFrame } from "./frame-context.ts";
import type { PushStateView } from "./ports.ts";

/** T8.3 (ADR-0026): Push-Zustand des Hubs und dieses Geräts; `run` führt eine Aktion aus und lädt neu. */
export function usePushSettings() {
  const settingsFrame = useSettingsFrame();
  const [state, setState] = useState<PushStateView | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [prefs, setPrefs] = useState(() => settingsFrame.pushDevice.readPrefs());
  const support = settingsFrame.pushDevice.pushSupport();

  const load = () =>
    settingsFrame.api
      .push()
      .then(setState)
      .catch((err) => setError(err instanceof Error ? err.message : "Push-Status nicht ladbar"));
  useEffect(() => {
    void load();
  }, []);

  const run = async <T,>(fn: () => Promise<T>, ok?: string) => {
    setError("");
    setInfo("");
    try {
      await fn();
      if (ok) setInfo(ok);
    } catch (err) {
      setError(err instanceof Error ? err.message : "fehlgeschlagen");
    }
    await load();
  };

  const mine = state?.subscriptions.filter((s) => s.mine && !s.gone) ?? [];
  const save = (p: typeof prefs) => {
    setPrefs(p);
    settingsFrame.pushDevice.writePrefs(p);
  };

  const setEnabled = (next: boolean) => settingsFrame.api.setPushEnabled(next);
  const sendTest = async () => {
    const r = await settingsFrame.api.pushTest();
    if (r.sent === 0) throw new Error(r.errors[0] ?? "Nicht zugestellt.");
  };
  const subscribe = (publicKey: string) => settingsFrame.pushDevice.subscribeThisDevice(publicKey);
  const unsubscribe = () => settingsFrame.pushDevice.unsubscribeThisDevice();

  return { state, error, info, prefs, support, run, mine, save, setEnabled, sendTest, subscribe, unsubscribe };
}
