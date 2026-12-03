import { fmtTime } from "../../../shared/i18n/format.ts";
import { formatWindowLabel } from "../domain/format.ts";

/** Bekannte Fenster-Ids mit deutscher Kurzform; sonst rohe Id. */
export function formatWindow(w: { id: string; utilization: number; resetsAt: string }): string {
  const label = formatWindowLabel(w.id);
  const pct = Math.round(w.utilization * 100);
  const reset = fmtTime(w.resetsAt);
  return `${label} ${pct}% · reset ${reset}`;
}
