/**
 * EPIC-P106 T106.42: sha256 eines Geräte-Tokens — gespeichert wird nur der Hash.
 * Liegt in `application/`, weil die Auth-Middleware des Hubs und die presentation des Features
 * denselben Hash brauchen und `infrastructure/` für Verbraucher gesperrt ist (D2).
 */
import { createHash } from "node:crypto";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
