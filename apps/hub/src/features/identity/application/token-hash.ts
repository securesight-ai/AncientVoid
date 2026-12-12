/**
 * EPIC-P106 T106.42 / EPIC-P112 M3: sha256 eines Geräte-Tokens — gespeichert wird nur der Hash.
 * Implementierung liegt in `shared/session/token-hash.ts` (Auth + Stream-Tickets + identity).
 */
export { hashToken } from "../../../shared/session/token-hash.ts";
