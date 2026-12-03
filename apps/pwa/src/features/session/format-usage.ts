/**
 * i18n-Fenstertext bleibt hier; reine USD-Formatierung in `domain/format-usage.ts`.
 */
export { formatUsd } from "./domain/format-usage.ts";
import { fmtTime } from "../../shared/i18n/format.ts";

/** Known window ids get a German label; anything else shows its raw id. */
const WINDOW_LABELS: Record<string, string> = {
  five_hour: "5h",
  seven_day: "7d",
};

export function formatWindow(w: { id: string; utilization: number; resetsAt: string }): string {
  const label = WINDOW_LABELS[w.id] ?? w.id;
  const pct = Math.round(w.utilization * 100);
  const reset = fmtTime(w.resetsAt);
  return `${label} ${pct}% · reset ${reset}`;
}
