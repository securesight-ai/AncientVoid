import { useCallback, useEffect, useState } from "preact/hooks";
import type { AppEntry, AppsLoad, AppsSaveFailure, AppsSaveResult } from "../domain/types.ts";
import { useAppsFrame } from "./frame-context.ts";

export type AppsModel = {
  /** Stand beim letzten Lesen; folgt Änderungen aus diesem und aus anderen Fenstern. */
  state: AppsLoad;
  /** Grund des letzten gescheiterten Schreibens; null, wenn keins scheiterte. */
  saveError: AppsSaveFailure | null;
  save: (entries: readonly AppEntry[]) => AppsSaveResult;
  reset: () => AppsSaveResult;
};

/** Der Stand folgt dem Speicher: nach jedem Schreiben hier und nach jedem Speicherereignis wird neu gelesen. */
export function useApps(): AppsModel {
  const { storage } = useAppsFrame();
  const [state, setState] = useState<AppsLoad>(() => storage.load());
  const [saveError, setSaveError] = useState<AppsSaveFailure | null>(null);
  useEffect(() => storage.subscribe(() => setState(storage.load())), [storage]);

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

/** Der Eintrag einer Kennung. `entry` fehlt, wenn die Liste ihn nicht trägt oder nicht lesbar ist. */
export function useAppEntry(appId: string | null): { state: AppsLoad; entry: AppEntry | undefined } {
  const { state } = useApps();
  const entry = appId === null || state.status !== "ok" ? undefined : state.entries.find((candidate) => candidate.id === appId);
  return { state, entry };
}

/** Die sichtbaren Apps in Listenreihenfolge für die Menüs. Ohne lesbare Liste keine: keine leere Menügruppe. */
export function useMenuApps(): AppEntry[] {
  const { state } = useApps();
  return state.status === "ok" ? state.entries.filter((entry) => entry.visible) : [];
}
