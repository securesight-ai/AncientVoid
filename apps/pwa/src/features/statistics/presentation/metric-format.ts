/**
 * EPIC-P66 T66.2: Wert- und Altersformat der Metrik-Zeilen — von der
 * Metrik-Seite (EPIC-P59) geteilt, damit beide Flächen identisch zeigen:
 * null bleibt „nicht gemeldet" (ADR-0023), nie eine 0.
 */
export function formatMetricValue(value: number | null, unit: string): string {
  if (value === null) return "nicht gemeldet";
  if (unit === "bool") return value ? "ja" : "nein";
  const abs = Math.abs(value);
  // Kleine Werte behalten zwei gültige Stellen: 0,02 s/token ist keine 0.
  const text =
    abs > 0 && abs < 0.1
      ? value.toLocaleString("de-DE", { maximumSignificantDigits: 2 })
      : (abs >= 1000 || Number.isInteger(value) ? Math.round(value) : Math.round(value * 10) / 10).toLocaleString("de-DE");
  return unit === "count" ? text : `${text} ${unit}`;
}

export function formatMetricAge(ts: string | null, nowMs: number = Date.now()): string {
  if (!ts) return "—";
  const sec = Math.max(0, Math.round((nowMs - Date.parse(ts)) / 1000));
  if (sec < 60) return `vor ${sec} s`;
  if (sec < 3600) return `vor ${Math.floor(sec / 60)} min`;
  return `vor ${Math.floor(sec / 3600)} h`;
}
