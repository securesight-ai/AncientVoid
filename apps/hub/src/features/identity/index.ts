/**
 * EPIC-P106 T106.42 — Feature `identity` (ADR-0146): Geräte-Token und WebAuthn-Dauerform.
 *
 * Früher lag das in `packages/core/src/modules/identity`; die Exporte dort sind weg. Nach außen
 * geht nur die Fabrik (D4: eine Fabrik, ein Pflicht-Parameter): sie nimmt den Datenbankgriff, und
 * die Composition hält dabei **eine** Instanz für Middleware, Routen und Fleet-Einladungen
 * (Weg B1 — dieselbe Hub-Datenbank, keine Zweitexemplare).
 */
import type { IdentityApi } from "./application/api.ts";
import type { IdentityDb } from "./application/ports.ts";
import { TokenService } from "./infrastructure/tokens.ts";
import { WebAuthnStore } from "./infrastructure/webauthn-store.ts";


/** Was `identity` braucht: den einen Datenbankgriff des Hub. */
export interface IdentityPorts {
  db: IdentityDb;
}

/** Feature-Fabrik: Token- und WebAuthn-Zugriff auf derselben Datenbank (D4). */
export function createIdentityFeature(ports: IdentityPorts): IdentityApi {
  return {
    tokens: new TokenService(ports.db),
    webauthn: new WebAuthnStore(ports.db),
  };
}
