// Kopie aus shared/status.ts (EPIC-P112 T112.103)
/** T8.1: session status in words a person uses. The raw value stays in
 * `data-status` and the CSS class. */
const LABEL: Record<string, string> = {
  starting: "startet",
  working: "arbeitet",
  idle: "bereit",
  waiting_approval: "Freigabe nötig",
  parked: "pausiert",
  stopped: "beendet",
  error: "Fehler",
  interrupted: "unterbrochen",
};

export function statusLabel(status: string): string {
  return LABEL[status] ?? status;
}

