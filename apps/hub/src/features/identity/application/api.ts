/**
 * EPIC-P106 T106.42 — öffentliche Form des Features `identity` (ADR-0146): Geräte-Token und
 * WebAuthn-Dauerform.
 *
 * Verbraucher außerhalb der Composition importieren nur diese Typen (D2 verbietet `index.ts` und
 * `infrastructure/`). Features untereinander dürfen gar nicht importieren (D1): wer eine einzelne
 * Methode braucht, erklärt sie in seinem eigenen Hafen.
 */

/** Frisch ausgestelltes Geräte-Token; der Klartext erscheint genau einmal. */
export interface IssuedToken {
  token: string;
  label: string;
}

/** Ein gespeicherter WebAuthn-Nachweis (T2.5: hier liegt nur die Dauerform, keine Krypto). */
export interface StoredCredential {
  deviceLabel: string;
  credentialId: string;
  /** base64url-encoded COSE public key */
  publicKey: string;
  counter: number;
  createdAt: string;
}

/** Geräte-Token: ausstellen, prüfen, zuordnen, widerrufen. */
export interface TokenServiceApi {
  issue(label: string, capabilities?: readonly string[]): IssuedToken;
  verify(token: string): boolean;
  hasHash(hash: string): boolean;
  identify(token: string): { label: string; capabilities: string[] } | null;
  list(): { label: string; createdAt: string; lastUsedAt: string | null; capabilities: string[] }[];
  revoke(label: string): number;
}

/** WebAuthn-Dauerform: Nachweis und Challenge je Gerät. */
export interface WebAuthnStoreApi {
  getCredential(deviceLabel: string): StoredCredential | undefined;
  saveCredential(cred: Omit<StoredCredential, "createdAt">): void;
  updateCounter(deviceLabel: string, counter: number): void;
  saveChallenge(deviceLabel: string, challenge: string, purpose: "register" | "assert"): void;
  takeChallenge(deviceLabel: string, purpose: "register" | "assert"): string | undefined;
}

/** Was die Composition einmal pro Hub baut und an Middleware wie an Routen weitergibt. */
export interface IdentityApi {
  tokens: TokenServiceApi;
  webauthn: WebAuthnStoreApi;
}
