const CLIENT_KEY = "ancientvoid.clientId";

function randomId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * One id per device. The hub leases a session to the device that wrote
 * last, so phone and desktop cannot both start a turn (AC-P5-4).
 */
export function clientId(): string {
  let id = localStorage.getItem(CLIENT_KEY);
  if (!id) {
    id = randomId();
    localStorage.setItem(CLIENT_KEY, id);
  }
  return id;
}

/** A fresh id for one send. A retry of the same send reuses it, so the hub runs it once. */
export function newInputId(): string {
  return randomId();
}

/** Server ack details that mean "someone else holds the session". */
export function steerRejectText(detail: string | undefined): string {
  if (detail === "writer lease held") {
    return "Ein anderes Gerät schreibt gerade in diese Session. Warten oder übernehmen.";
  }
  if (detail === "revision conflict") {
    return "Die Session hat sich inzwischen geändert. Bitte erneut senden.";
  }
  return detail ?? "Antwort wurde abgelehnt";
}
