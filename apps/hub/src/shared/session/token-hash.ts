/**
 * EPIC-P112 M3 — Token-Hash für Auth und Stream-Tickets in shared/session.
 * Herkunft: `features/identity/application/token-hash.ts` (Technik-Kopie, ADR-0146).
 */
import { createHash } from "node:crypto";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
