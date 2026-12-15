/**
 * Kopie aus shared/first-run.ts (EPIC-P112 T112.66).
 * Gleicher KEY wie die Schreibseite: noteApprovalDecided in der Session-HTTP
 * (features/session/infrastructure/first-run.ts) und den eigenen Kopien der Features.
 * Subscribe pollt, weil die Listener-Menge in shared getrennt ist.
 */
const KEY = "ancientvoid.firstRun";

type State = "armed" | "signal" | "done";

function read(): State | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "armed" || v === "signal" || v === "done" ? v : null;
  } catch {
    return null;
  }
}

function write(state: State): void {
  try {
    localStorage.setItem(KEY, state);
  } catch {
    /* Speicher voll: kein Signal */
  }
}

export function armFirstRun(): void {
  if (read() === null) write("armed");
}

export function firstSignalPending(): boolean {
  return read() === "signal";
}

export function dismissFirstSignal(): void {
  if (read() === "signal") write("done");
}

/** Polling: die Schreibseite (Session-HTTP, Approvals) setzt denselben KEY, ohne unsere Listener zu kennen. */
export function subscribeFirstApproval(fn: () => void): () => void {
  const id = window.setInterval(fn, 400);
  return () => window.clearInterval(id);
}
