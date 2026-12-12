import { fmtTime } from "../../../shared/i18n/format.ts";

// Kopie aus overview/application/format-window.ts (EPIC-P112 T112.62)

const WINDOW_LABELS: Record<string, string> = {
  five_hour: "5h",
  seven_day: "7d",
};

function formatWindowLabel(id: string): string {
  return WINDOW_LABELS[id] ?? id;
}

/** Bekannte Fenster-Ids mit Kurzform; sonst rohe Id. */
export function formatWindow(w: { id: string; utilization: number; resetsAt: string }): string {
  const label = formatWindowLabel(w.id);
  const pct = Math.round(w.utilization * 100);
  const reset = fmtTime(w.resetsAt);
  return `${label} ${pct}% · reset ${reset}`;
}
