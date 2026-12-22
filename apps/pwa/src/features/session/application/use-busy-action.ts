import { useState } from "preact/hooks";

/** Fehlertext eines geworfenen Werts; `fallback` gilt nur, wenn kein `Error` kam und kein Text gewünscht ist. */
export const errorText = (err: unknown, fallback?: string): string => (err instanceof Error ? err.message : (fallback ?? String(err)));

/**
 * Eine Aktion mit `busy` und `error`: `run(fn)` setzt `busy`, löscht den alten Fehler, wartet auf `fn` und
 * meldet, ob sie gelang. Ein Fehlschlag steht als Text in `error`; `busy` fällt in jedem Fall zurück.
 */
export function useBusyAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}
