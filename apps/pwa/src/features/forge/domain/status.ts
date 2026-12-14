/** Domänen-Helfer für Pipeline-/Job-Status (T112.82). */

export function statusClass(status: string): string {
  return status === "success" ? "fp-ok" : status === "failed" ? "fp-fail" : status === "running" ? "fp-run" : "fp-neutral";
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    success: "erfolgreich",
    failed: "fehlgeschlagen",
    running: "läuft",
    pending: "wartet (Runner)",
    canceled: "abgebrochen",
    skipped: "übersprungen",
    manual: "manuell",
    created: "angelegt",
  };
  return map[status] ?? status;
}

export function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 8) : "—";
}

export function formatForgeTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("de-DE") : "—";
}
