import type { AppsStoragePort } from "../application/ports.ts";
import { parseApps, serializeApps } from "../domain/parse.ts";
import type { AppEntry, AppsLoad, AppsSaveResult } from "../domain/types.ts";

/** EPIC-P115 Regel 2: `{version:1, entries}` im localStorage dieses Browserprofils, unter der Hub-Origin getrennt. */
export const APPS_KEY = "ancientvoid.apps.v1";

export type AppsStorageDeps = {
  /** Zulässige Symbol-IDs; die erste ist der Ersatz für ein unbekanntes Symbol. */
  icons: readonly string[];
  read?: () => string | null;
  write?: (raw: string) => void;
  /** Meldet Schreibvorgänge anderer Fenster: der geänderte Schlüssel oder null für „alles gelöscht“. */
  watch?: (listener: (key: string | null) => void) => () => void;
};

const readDefault = (): string | null => globalThis.localStorage.getItem(APPS_KEY);
const writeDefault = (raw: string): void => globalThis.localStorage.setItem(APPS_KEY, raw);
function watchDefault(listener: (key: string | null) => void): () => void {
  const handler = (event: StorageEvent) => listener(event.key);
  globalThis.window.addEventListener("storage", handler);
  return () => globalThis.window.removeEventListener("storage", handler);
}

/** Lesen validiert immer; Schreiben geht nur von einem lesbaren Stand aus, und ein Fehlschlag lässt ihn stehen. */
export function createAppsStorage(deps: AppsStorageDeps): AppsStoragePort {
  const read = deps.read ?? readDefault;
  const write = deps.write ?? writeDefault;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const load = (): AppsLoad => {
    let raw: string | null;
    try {
      raw = read();
    } catch {
      return { status: "unavailable", entries: [], defects: [], notices: [] };
    }
    return parseApps(raw, { icons: deps.icons });
  };
  const writeNow = (entries: readonly AppEntry[]): AppsSaveResult => {
    const raw = serializeApps(entries, { icons: deps.icons });
    if (raw === null) return { ok: false, reason: "invalid" };
    try {
      write(raw);
    } catch {
      return { ok: false, reason: "write" };
    }
    notify();
    return { ok: true };
  };
  const save = (entries: readonly AppEntry[]): AppsSaveResult => {
    // Nur von einem lesbaren Stand aus: eine fremde Version oder ein unlesbarer Speicher bleibt stehen.
    const current = load();
    if (current.status !== "ok") return { ok: false, reason: current.status };
    return writeNow(entries);
  };
  const reset = (): AppsSaveResult => {
    const current = load();
    if (current.status === "unsupported" || current.status === "unavailable") return { ok: false, reason: current.status };
    return writeNow([]);
  };

  let unwatch: (() => void) | null = null;
  return {
    key: APPS_KEY,
    load,
    save,
    reset,
    subscribe(listener) {
      listeners.add(listener);
      unwatch ??= deps.watch?.((key) => {
        if (key === APPS_KEY || key === null) notify();
      }) ?? null;
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          unwatch?.();
          unwatch = null;
        }
      };
    },
  };
}
