/** Persönliche Arbeitsnotiz je Session (gerätelokal): Meldungen an die offene Ansicht — je App-Instanz. */
import type { SessionDeviceStore } from "./ports.ts";

export function createStatusNotes(device: Pick<SessionDeviceStore, "readStatusNote" | "writeStatusNote">) {
  const noteListeners = new Set<() => void>();
  const openListeners = new Set<() => void>();
  return {
    /** P101 T101.12: instanz-lokal statt window-CustomEvent. */
    subscribe(fn: () => void): () => void {
      noteListeners.add(fn);
      return () => {
        noteListeners.delete(fn);
      };
    },
    subscribeOpen(fn: () => void): () => void {
      openListeners.add(fn);
      return () => {
        openListeners.delete(fn);
      };
    },
    requestOpen(): void {
      for (const fn of openListeners) fn();
    },
    read(id: string): string {
      return device.readStatusNote(id);
    },
    save(id: string, text: string): void {
      device.writeStatusNote(id, text);
      for (const fn of noteListeners) fn();
    },
  };
}
export type StatusNotesStore = ReturnType<typeof createStatusNotes>;
