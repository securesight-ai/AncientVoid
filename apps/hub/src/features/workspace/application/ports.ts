/**
 * EPIC-P106 T106.41 (PR 2/3) — Häfen der Main-Sync-Fläche.
 * SettingsStore der Composition erfüllt MainSyncKV strukturell.
 */

/** Minimaler KV-Zugriff, wie ihn SettingsStore auf der config-Tabelle bereitstellt. */
export interface MainSyncKV {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}
