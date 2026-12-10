/**
 * EPIC-P106 T106.42 — Composition-Bindung für `identity` (ADR-0146): Token- und WebAuthn-Zugriff
 * auf **derselben** Hub-Datenbank. Die Datenbank gehört der Composition (Weg B1, T74.6/ADR-0019):
 * fleet, Sitzungs-Entwürfe und die Auth-Middleware teilen sich denselben Griff, kein Zweitexemplar.
 */
import type {
  AccessPathInput,
  IdentityApi,
  RelyingPartiesConfig,
  WebAuthnStoreApi,
} from "../features/identity/application/api.ts";
import type { IdentityDb } from "../features/identity/application/ports.ts";
import { relyingPartiesFrom } from "../features/identity/application/api.ts";
import { createIdentityFeature } from "../features/identity/index.ts";

export function wireIdentity(db: IdentityDb): IdentityApi {
  return createIdentityFeature({ db });
}

/** Die bisherige Einzeladresse aus `webauthn` — vor ADR-0150 der einzige Zugangsweg. */
export interface BisherigeAdresse {
  rpName: string;
  rpId: string;
  origin: string;
}

/**
 * ADR-0150: die WebAuthn-Seiten des Hub — ein Passkey je Zugangsweg. Nachweise von vor den
 * Zugangswegen gehören zur bisherigen rpId; der Hub trägt das beim Start ein, danach gibt es
 * keine Zeile ohne rpId mehr.
 */
export function wireWebAuthn(
  store: WebAuthnStoreApi,
  bisher: BisherigeAdresse,
  accessPaths: readonly AccessPathInput[],
): { store: WebAuthnStoreApi; config: RelyingPartiesConfig } {
  store.adoptLegacyRelyingParty(bisher.rpId);
  return { store, config: relyingPartiesFrom({ ...bisher, accessPaths }) };
}
