const CLIENT_KEY = "ancientvoid.clientId";

function randomId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * One id per device. The hub leases a session to the device that wrote
 * last, so phone and desktop cannot both start a turn (AC-P5-4).
 */
export function clientId(): string {
  let id = localStorage.getItem(CLIENT_KEY);
  if (!id) {
    id = randomId();
    localStorage.setItem(CLIENT_KEY, id);
  }
  return id;
}

/** A fresh id for one send. A retry of the same send reuses it, so the hub runs it once. */
export function newInputId(): string {
  return randomId();
}

/** Server ack details that mean "someone else holds the session". */
export function steerRejectText(detail: string | undefined): string {
  if (detail === "writer lease held") {
    return "Ein anderes Gerät schreibt gerade in diese Session. Warten oder übernehmen.";
  }
  if (detail === "revision conflict") {
    return "Die Session hat sich inzwischen geändert. Bitte erneut senden.";
  }
  return detail ?? "Antwort wurde abgelehnt";
}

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
