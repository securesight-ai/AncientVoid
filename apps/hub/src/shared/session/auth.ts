/**
 * EPIC-P101 T101.21 / ADR-0146 E2 — Auth-Anteil von shared/session.
 * Geräte-Token prüfen/identifizieren; Implementierung von TokenService
 * über Composition (kein Import aus @ancientvoid/core hier).
 */
export interface SessionAuthIdentity {
  label: string;
  capabilities: string[];
}

/** Bearer-/Geräte-Token für Hub-HTTP/WS. */
export interface SessionAuth {
  verify(token: string): boolean;
  identify(token: string): SessionAuthIdentity | null;
  hasHash(hash: string): boolean;
}
