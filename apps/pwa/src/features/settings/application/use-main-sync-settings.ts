import { useEffect, useState } from "preact/hooks";
import type { MainSyncSettings as MainSyncSettingsDto } from "@ancientvoid/contracts";
import { useSettingsFrame } from "./frame-context.ts";

export type MainSyncOverride = Partial<Omit<MainSyncSettingsDto, "onlyWhenIdle">>;

export interface MainSyncState {
  global: MainSyncSettingsDto;
  projects: Record<string, MainSyncOverride>;
}

/** EPIC-P67 T67.7: Main-Synchronisation laden und komplett speichern (PUT); fehlende Einträge gelten als Defaults (K7). */
export function useMainSyncSettings() {
  const settingsFrame = useSettingsFrame();
  const [state, setState] = useState<MainSyncState | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [projects, setProjects] = useState<{ path: string; name: string }[]>([]);

  useEffect(() => {
    settingsFrame.api
      .mainSyncSettings()
      .then((s) => setState({ global: s.global.value, projects: s.projects.value }))
      .catch(() => setState(null));
    settingsFrame.api
      .projects()
      .then((p) => setProjects(p.projects.filter((x) => x.isGit !== false).map((x) => ({ path: x.path, name: x.name }))))
      .catch(() => setProjects([]));
  }, []);

  const save = async (next: MainSyncState) => {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await settingsFrame.api.saveMainSyncSettings({ global: { ...next.global, onlyWhenIdle: true }, projects: next.projects });
      setState({ global: saved.global.value, projects: saved.projects.value });
      setMessage({ ok: true, text: "Gespeichert." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Speichern fehlgeschlagen" });
    } finally {
      setBusy(false);
    }
  };

  return { state, setState, message, busy, projects, save };
}
