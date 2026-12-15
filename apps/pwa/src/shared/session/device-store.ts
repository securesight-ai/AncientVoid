/**
 * Gerätezustand im Browser (sessionStorage je Tab, localStorage je Gerät) — EPIC-P112 T112.119.
 * Eine Stelle für den Zugriff, damit `presentation/` ohne eigene I/O auskommt (N19).
 * Ohne Storage (Tests, privater Modus mit Sperre) liefert `get` null und `set`/`remove` tun nichts.
 */
function store(pick: () => Storage | undefined) {
  return {
    get(key: string): string | null {
      try {
        return pick()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    set(key: string, value: string): void {
      pick()?.setItem(key, value);
    },
    remove(key: string): void {
      pick()?.removeItem(key);
    },
  };
}

export const deviceSession = store(() => globalThis.sessionStorage);
export const deviceLocal = store(() => globalThis.localStorage);
