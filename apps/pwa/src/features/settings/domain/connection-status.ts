/** Reine Status-Texte für Verbindungs-Einträge (T101.26). */

export function vwStatusText(
  lastSeenAt: string | null | undefined,
  formatAgo: (iso: string) => string,
): { text: string; ok: boolean } {
  if (!lastSeenAt) return { text: "noch nie gemeldet", ok: false };
  return { text: `gemeldet ${formatAgo(lastSeenAt)}`, ok: true };
}

export function endpointStatusText(
  probe: { ok: boolean; httpStatus?: number | null; detail?: string | null; at: string } | null | undefined,
  formatAgo: (iso: string) => string,
): { text: string; ok: boolean | null } {
  if (!probe) return { text: "nie geprüft", ok: null };
  if (probe.ok) return { text: `erreichbar (HTTP ${probe.httpStatus}) · ${formatAgo(probe.at)}`, ok: true };
  return { text: `nicht erreichbar${probe.detail ? ` · ${probe.detail}` : ""}`, ok: false };
}
