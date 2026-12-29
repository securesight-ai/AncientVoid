import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { DesktopAppStart, DesktopAppsState } from "@ancientvoid/contracts";
import type { AppEntry, AppsLoad, AppsSaveFailure, AppsSaveResult } from "../domain/types.ts";
import type { AppsStoragePort, VaultRoot } from "./ports.ts";
import { useAppsFrame } from "./frame-context.ts";

export type AppsModel = {
  /** Stand beim letzten Lesen; folgt Änderungen aus diesem und aus anderen Fenstern. */
  state: AppsLoad;
  /** Grund des letzten gescheiterten Schreibens; null, wenn keins scheiterte. */
  saveError: AppsSaveFailure | null;
  save: (entries: readonly AppEntry[]) => AppsSaveResult;
  reset: () => AppsSaveResult;
};

/** Der Stand eines Speichers; folgt Änderungen aus diesem und aus anderen Fenstern. */
export function useAppsState(storage: AppsStoragePort): AppsLoad {
  const [state, setState] = useState<AppsLoad>(() => storage.load());
  useEffect(() => storage.subscribe(() => setState(storage.load())), [storage]);
  return state;
}

/** Die Notizen-Ordner des Hubs; gelesen, sobald `wanted`. Ein scheiternder Abruf lässt die Auswahl leer. */
export function useVaultRoots(wanted: boolean): VaultRoot[] {
  const { vaultRoots } = useAppsFrame();
  const [roots, setRoots] = useState<VaultRoot[]>([]);
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    void vaultRoots().then((list) => { if (alive) setRoots(list); }, () => undefined);
    return () => { alive = false; };
  }, [vaultRoots, wanted]);
  return roots;
}

/** EPIC-P125: der Starter am Rechner des Hubs, gelesen sobald `wanted`; `failed`, wenn der Hub nicht antwortet. */
export function useLauncher(wanted: boolean): DesktopAppsState | "failed" | null {
  const { launcher } = useAppsFrame();
  const [state, setState] = useState<DesktopAppsState | "failed" | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    void launcher.state().then((result) => { if (alive) setState(result); }, () => { if (alive) setState("failed"); });
    return () => { alive = false; };
  }, [launcher, wanted]);
  return state;
}

/** EPIC-P125: der Start eines Starter-Eintrags — `running`, solange der Hub nicht geantwortet hat; `again` startet nochmals. */
export function useDesktopLaunch(desktopId: string): { launch: DesktopAppStart | "running"; again: () => void } {
  const { launcher } = useAppsFrame();
  const [launch, setLaunch] = useState<DesktopAppStart | "running">("running");
  useEffect(() => {
    let alive = true;
    void launcher.start(desktopId).then((result) => { if (alive) setLaunch(result); });
    return () => { alive = false; };
  }, [launcher, desktopId]);
  const again = useCallback(() => {
    setLaunch("running");
    void launcher.start(desktopId).then(setLaunch);
  }, [launcher, desktopId]);
  return { launch, again };
}

/** EPIC-P125 T125.5: Das Symbol eines Starter-Eintrags aus dem Speicher des Browsers; null, solange es lädt und wenn der Hub keins hat. */
export function useLauncherIcon(desktopId: string | null): string | null {
  const { iconUrl } = useAppsFrame();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (desktopId === null) return;
    let alive = true;
    void iconUrl(desktopId).then((result) => { if (alive) setUrl(result); });
    return () => { alive = false; };
  }, [iconUrl, desktopId]);
  return url;
}

/** Der Stand folgt dem Speicher: nach jedem Schreiben hier und nach jedem Speicherereignis wird neu gelesen. */
export function useApps(): AppsModel {
  const { storage } = useAppsFrame();
  const state = useAppsState(storage);
  const [saveError, setSaveError] = useState<AppsSaveFailure | null>(null);

  const save = useCallback((entries: readonly AppEntry[]) => {
    const result = storage.save(entries);
    setSaveError(result.ok ? null : result.reason);
    return result;
  }, [storage]);
  const reset = useCallback(() => {
    const result = storage.reset();
    setSaveError(result.ok ? null : result.reason);
    return result;
  }, [storage]);
  return { state, saveError, save, reset };
}

/** Was die Seite zur letzten Antwort des Öffnens sagt: das Fenster war schon offen, oder der Browser blockierte es. */
export type AppWindowNotice = "focused" | "blocked";

export type AppWindow = {
  /** Die App hat gerade ein offenes eigenes Fenster. */
  open: boolean;
  /** Wie oft die Quelle nach einer Rückkehr neu eingebunden wurde — der Schlüssel des Rahmens. */
  generation: number;
  notice: AppWindowNotice | null;
  /** Öffnet das eigene Fenster: ein offenes kommt nach vorn, ein blockiertes wird gemeldet. */
  openWindow: () => void;
  /** „Hier weiter“: schließt das eigene Fenster; danach liest die Quelle den gespeicherten Stand neu. */
  takeBack: () => void;
};

/** Der Ablauf rund ums eigene Fenster (Pilot T115.1, Folge 2: Zurückholen bindet die Quelle neu ein). */
export function useAppWindow(appId: string): AppWindow {
  const frame = useAppsFrame();
  const [open, setOpen] = useState(() => frame.appWindowOpen(appId));
  const [generation, setGeneration] = useState(0);
  const [notice, setNotice] = useState<AppWindowNotice | null>(null);
  const recall = useRef(false);
  useEffect(() => frame.subscribeAppWindows(() => {
    const now = frame.appWindowOpen(appId);
    if (recall.current && !now) {
      recall.current = false;
      setGeneration((count) => count + 1);
    }
    setOpen(now);
  }), [frame, appId]);
  const openWindow = useCallback((): void => {
    void frame.openAppWindow(appId).then((result) => setNotice(result === "opened" ? null : result));
  }, [frame, appId]);
  const takeBack = useCallback((): void => {
    recall.current = frame.recallAppWindow(appId);
  }, [frame, appId]);
  return { open, generation, notice, openWindow, takeBack };
}

/** Eingebaute App ohne fremde URL oder Änderung an der Geräteliste. */
export const STUDIO = { id: "ac1e0000-57ad-4100-9000-000000000001", kind: "studio", name: "AncientStudio", icon: "medien", visible: true } as const;
type PageEntry = AppEntry | typeof STUDIO;

export function useAppPages(): { state: AppsLoad; entries: PageEntry[] } {
  const { state } = useApps();
  const { launcher } = useAppsFrame();
  const entries = state.status === "ok" ? state.entries : [];
  return { state, entries: launcher.studio ? [...entries.filter(e => e.id !== STUDIO.id), STUDIO] : entries };
}

/** Der Eintrag einer Kennung. `entry` fehlt, wenn die Liste ihn nicht trägt oder nicht lesbar ist. */
export function useAppEntry(appId: string | null): { state: AppsLoad; entry: PageEntry | undefined } {
  const { state, entries } = useAppPages();
  const entry = appId === null ? undefined : entries.find((candidate) => candidate.id === appId);
  return { state, entry };
}

/** Die sichtbaren Apps in Listenreihenfolge für die Menüs. Ohne lesbare Liste keine: keine leere Menügruppe. */
export function useMenuApps(): PageEntry[] {
  const { entries } = useAppPages();
  const { studio } = useAppsFrame().launcher;
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!studio) return;
    const controller = new AbortController();
    void studio("installed", { signal: controller.signal }).then(res => res.json())
      .then(data => setAvailable(data.enabled === true)).catch(() => undefined);
    return () => controller.abort();
  }, [studio]);
  return entries.filter(entry => entry.visible && (entry.kind !== "studio" || available));
}
