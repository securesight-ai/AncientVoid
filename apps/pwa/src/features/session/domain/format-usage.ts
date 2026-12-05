/**
 * P101 T101.13 — Kopie aus features/overview/Dashboard (kein Feature→Feature-Import).
 * T101.23: reine Formatierung ohne i18n/Uhr.
 */
export function formatUsd(n: number): string {
  if (n === 0) return "$0";
  return n < 1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`;
}
