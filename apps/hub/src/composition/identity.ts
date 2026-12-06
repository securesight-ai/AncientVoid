/**
 * EPIC-P106 T106.42 — Composition-Bindung für `identity` (ADR-0146): Token- und WebAuthn-Zugriff
 * auf **derselben** Hub-Datenbank. Die Datenbank gehört der Composition (Weg B1, T74.6/ADR-0019):
 * fleet, Sitzungs-Entwürfe und die Auth-Middleware teilen sich denselben Griff, kein Zweitexemplar.
 */
import type { IdentityApi } from "../features/identity/application/api.ts";
import type { IdentityDb } from "../features/identity/application/ports.ts";
import { createIdentityFeature } from "../features/identity/index.ts";

export function wireIdentity(db: IdentityDb): IdentityApi {
  return createIdentityFeature({ db });
}
