/** T106.61: shared helpers for session lifecycle slices. */
export const RECOVERY_CONCURRENCY = 6;

// BUG-0391: die Übersicht überspringt Archiv-Zeilen — Arbeit daran startet erst nach dem Zurückholen.
export const ARCHIVED_DETAIL = "Session ist archiviert — zuerst aus dem Archiv holen.";

export const STEER_TIMEOUT_DETAIL =
  "steer timeout — unclear whether the input arrived; read the session before retrying";

// BUG-0487: eine Session, deren Wiederherstellung nach dem Start des Hubs noch läuft.
export const RECOVERING_DETAIL = "Session wird wiederhergestellt — kurz warten, dann erneut senden.";

export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
