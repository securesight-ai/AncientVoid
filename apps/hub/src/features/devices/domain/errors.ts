/**
 * EPIC-P42 (ADR-0067), EPIC-P106 T106.35: Fehler und Log-Maskierung der Android-Testgeräte — rein.
 * Der Prozess-Port `DeviceExec` liegt in application/ports.ts.
 */

/** Fehlercode des Geräte-Dienstes; HTTP-Mappt in den Hub-Routen. */
export type DeviceErrorCode = "unavailable" | "not_found" | "quota" | "busy" | "conflict" | "blocked" | "failed";

export class DeviceError extends Error {
  readonly code: DeviceErrorCode;
  constructor(code: DeviceErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** Sichtbare Log-Maskierung: Träger-Tokens und Passwort-Felder, ohne Logs unleserlich zu machen. */
export function maskDeviceLog(text: string): string {
  return text
    .replace(/(Bearer\s+)[A-Za-z0-9._-]{8,}/gi, "$1<redacted>")
    .replace(/((?:password|token|secret)=)[^\s&]+/gi, "$1<redacted>");
}
