/**
 * P101 T101.13 — Kopie aus features/overview/Dashboard (kein Feature→Feature-Import).
 */
import { fmtTime } from "../../shared/i18n/format.ts";

export function formatUsd(n: number): string {
  if (n === 0) return "$0";
  return n < 1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`;
}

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
