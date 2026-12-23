import type { AppEntry, AppsLoad, AppsSaveResult } from "../domain/types.ts";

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
