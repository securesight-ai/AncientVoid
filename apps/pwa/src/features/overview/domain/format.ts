/** Reine Formatierung für Übersichtskarten (T101.26). */

export function formatUsd(n: number): string {
  if (n === 0) return "$0";
  return n < 1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`;
}

export function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

const WINDOW_LABELS: Record<string, string> = {
  five_hour: "5h",
  seven_day: "7d",
};

export function formatWindowLabel(id: string): string {
  return WINDOW_LABELS[id] ?? id;
}

/** Lesbares Host-Label (Fleet-Label oder Id). */
export function hostLabel(
  hosts: readonly { hostId: string; label?: string | null }[],
  hostId: string,
  localLabel = "dieser Rechner",
): string {
  const host = hosts.find((h) => h.hostId === hostId);
  if (host?.label) return host.label;
  if (hostId === "local") return localLabel;
  return hostId;
}
