import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import type { RegistrationResponseJSON, AuthenticationResponseJSON } from "@simplewebauthn/server";
import type { FastifyRequest } from "fastify";
import type { RelyingParty, RelyingPartiesConfig, WebAuthnStoreApi } from "../application/api.ts";
import { resolveRelyingParty } from "../domain/relying-party.ts";

/**
 * T2.5 (EPIC-P2 §3): real WebAuthn registration + assertion for
 * `destructive` approvals. Uses @simplewebauthn/server rather than
 * hand-rolled CBOR/COSE/signature parsing — this is exactly the kind of
 * crypto-correctness-matters code an established, audited library exists
 * for; reimplementing it would be a real security risk for no benefit.
 *
 * rpId/origin come from HubConfig.webauthn — see its doc comment for why
 * the shipped defaults (localhost) MUST be overridden for a real Tailscale
 * deployment; WebAuthn's origin check is the whole phishing-resistance
 * point, not a formality to relax.
 *
 * ADR-0150: der Hub kennt mehrere Zugangsweg (je Adresse eine Relying-Party).
 * Jede Zeremonie läuft gegen genau die eine, von der die Anfrage kommt.
 */

export function createWebAuthnRoutes(store: WebAuthnStoreApi, cfg: RelyingPartiesConfig, fingerprintOf: (response: unknown) => string) {
  return {
    /** Die Relying-Party des Zugangswegs, von dem die Anfrage kommt; null = für diese Adresse ist kein Weg konfiguriert. */
    relyingParty(req: FastifyRequest): RelyingParty | null {
      const { origin, host } = req.headers;
      // Fehlende Kopfzeilen dürfen nicht als `undefined` landen (exactOptionalPropertyTypes).
      return resolveRelyingParty(cfg, { ...(origin !== undefined && { origin }), ...(host !== undefined && { host }) });
    },

    async registerOptions(deviceLabel: string, rp: RelyingParty) {
      const existing = store.getCredential(deviceLabel, rp.rpId);
      const options = await generateRegistrationOptions({
        rpName: cfg.rpName,
        rpID: rp.rpId,
        userName: deviceLabel,
        attestationType: "none",
        excludeCredentials: existing ? [{ id: existing.credentialId }] : [],
        authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
      });
      store.saveChallenge(deviceLabel, options.challenge, "register");
      return options;
    },

    async registerVerify(
      deviceLabel: string,
      rp: RelyingParty,
      response: RegistrationResponseJSON,
    ): Promise<{ ok: boolean; detail?: string }> {
      const expectedChallenge = store.takeChallenge(deviceLabel, "register");
      if (!expectedChallenge) return { ok: false, detail: "no pending registration challenge for this device" };
      let verification;
      try {
        verification = await verifyRegistrationResponse({
          response,
          expectedChallenge,
          expectedOrigin: rp.origin,
          expectedRPID: rp.rpId,
        });
      } catch (err) {
        return { ok: false, detail: err instanceof Error ? err.message : String(err) };
      }
      if (!verification.verified || !verification.registrationInfo) {
        return { ok: false, detail: "registration verification failed" };
      }
      const { credential } = verification.registrationInfo;
      store.saveCredential({
        deviceLabel,
        rpId: rp.rpId,
        credentialId: credential.id,
        publicKey: isoBase64URL.fromBuffer(credential.publicKey),
        counter: credential.counter,
      });
      return { ok: true };
    },

    async assertOptions(
      deviceLabel: string,
      rp: RelyingParty,
    ): Promise<{ ok: true; options: unknown } | { ok: false; code: "passkey_missing"; detail: string }> {
      const cred = store.getCredential(deviceLabel, rp.rpId);
      // BUG-0483: der Grund ist maschinenlesbar, damit die Oberfläche ihn übersetzt und den nächsten Schritt nennt.
      if (!cred) return { ok: false, code: "passkey_missing", detail: "no passkey registered for this device" };
      const options = await generateAuthenticationOptions({
        rpID: rp.rpId,
        allowCredentials: [{ id: cred.credentialId }],
        userVerification: "required", // destructive approvals require real biometric/PIN verification, not mere presence
      });
      store.saveChallenge(deviceLabel, options.challenge, "assert");
      return { ok: true, options };
    },

    /**
     * Returns a real, verified assertion fingerprint on success — a
     * SHA-256 hash of the verified response, stored as
     * ApprovalRequest.signature (ADR-0007's honest caveat: this is an
     * audit fingerprint of an already-cryptographically-verified
     * assertion, not the raw ECDSA signature bytes, which the library
     * doesn't expose past its own verification boundary).
     */
    async assertVerify(
      deviceLabel: string,
      rp: RelyingParty,
      response: AuthenticationResponseJSON,
    ): Promise<{ ok: true; fingerprint: string } | { ok: false; detail: string }> {
      const cred = store.getCredential(deviceLabel, rp.rpId);
      if (!cred) return { ok: false, detail: "no passkey registered for this device" };
      const expectedChallenge = store.takeChallenge(deviceLabel, "assert");
      if (!expectedChallenge) return { ok: false, detail: "no pending assertion challenge for this device" };
      let verification;
      try {
        verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge,
          expectedOrigin: rp.origin,
          expectedRPID: rp.rpId,
          requireUserVerification: true,
          credential: {
            id: cred.credentialId,
            publicKey: isoBase64URL.toBuffer(cred.publicKey),
            counter: cred.counter,
          },
        });
      } catch (err) {
        return { ok: false, detail: err instanceof Error ? err.message : String(err) };
      }
      if (!verification.verified) return { ok: false, detail: "assertion verification failed" };
      // Clone-detection (WebAuthn spec guidance): persist the new counter
      // so a cloned authenticator replaying an old counter value fails
      // verification next time (@simplewebauthn/server itself rejects a
      // non-increasing counter inside verifyAuthenticationResponse when
      // the authenticator reports one, this just keeps our side current).
      store.updateCounter(deviceLabel, rp.rpId, verification.authenticationInfo.newCounter);
      const fingerprint = fingerprintOf(response);
      return { ok: true, fingerprint };
    },

    /** BUG-0483: hat dieses Gerät auf dieser Adresse einen Passkey? */
    registered(deviceLabel: string, rp: RelyingParty): boolean {
      return store.getCredential(deviceLabel, rp.rpId) !== undefined;
    },
  };
}
