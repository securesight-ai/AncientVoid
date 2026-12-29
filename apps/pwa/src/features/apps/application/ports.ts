import type { DesktopAppStart, DesktopAppsState } from "@ancientvoid/contracts";
import type { AppEntry, AppsLoad, AppsSaveResult } from "../domain/types.ts";

/** EPIC-P115 T115.5: ein Notizen-Ordner des Hubs, wie die Notizenansicht ihn kennt. */
export type VaultRoot = { root: string; label: string };

/** Port: die Geräteliste der Apps. Infrastruktur (`apps-storage.ts`) implementiert ihn. */
export type AppsStoragePort = {
  readonly key: string;
  load(): AppsLoad;
  save(entries: readonly AppEntry[]): AppsSaveResult;
  /** Schreibt eine leere Liste; gemeint für ein beschädigtes Dokument. */
  reset(): AppsSaveResult;
  /** Ruft `listener`, wenn sich der Stand geändert hat: hier oder in einem anderen Fenster. */
  subscribe(listener: () => void): () => void;
};

export type StudioRequest = (path: string, init?: RequestInit) => Promise<Response>;

/** EPIC-P125 (ADR-0167): der Starter am Rechner des Hubs — Liste und Start über die API des Hubs. */
export type AppsLauncherPort = {
  /** EPIC-P125/P115 (ADR-0189): die festen Wege zum Studio-Panel dieses Rechners. */
  studio?: StudioRequest;
  /** Die Einträge des Starters; `available: false`, wenn der Rechner keinen Starter hat. */
  state(): Promise<DesktopAppsState>;
  /** Startet den Eintrag am Rechner des Hubs; `ok: false` nennt den Grund. */
  start(desktopId: string): Promise<DesktopAppStart>;
  /** EPIC-P125 T125.5: das Symbol eines Eintrags als Datei; null, wenn der Hub keins hat. */
  icon(desktopId: string): Promise<Blob | null>;
};
