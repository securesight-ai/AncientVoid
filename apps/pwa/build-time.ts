/** EPIC-P116 T116.4: Bauzeit eines Bündels. Zwei Bauten desselben sauberen Commits müssen
 * gleiche Dateien ergeben — deshalb kommt der Zeitstempel aus Git, nicht aus der Wanduhr.
 * Reihenfolge: SOURCE_DATE_EPOCH (Reproducible-Builds-Konvention) → Commit-Datum (sauberer Baum)
 * → Wanduhr (schmutziger Baum oder kein Git: ehrlich „jetzt“, nicht reproduzierbar). */
export function builtAtFor(input: { sourceDateEpoch?: string | undefined; commitDate?: string | null; dirty: boolean | null; now: Date }): string {
  const epoch = Number(input.sourceDateEpoch);
  if (input.sourceDateEpoch !== undefined && input.sourceDateEpoch !== "" && Number.isInteger(epoch) && epoch >= 0) return new Date(epoch * 1000).toISOString();
  if (input.dirty === false && input.commitDate) {
    const t = new Date(input.commitDate);
    if (!Number.isNaN(t.getTime())) return t.toISOString();
  }
  return input.now.toISOString();
}
