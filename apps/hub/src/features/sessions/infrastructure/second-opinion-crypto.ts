import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { SecondOpinionConsent } from "../application/second-opinion-ports.ts";
import { consentRumpf, liesConsent } from "../domain/second-opinion-consent.ts";

/**
 * EPIC-P117 T117.9 — Signieren und Prüfen der Freigabe einer Zweitmeinung (ADR-0155 §3):
 * HMAC-SHA256 über den Token-Rumpf. Der Schlüssel gehört zu einem Hub-Lauf
 * (`composition/second-opinion.ts` zieht ihn beim Start) — nach einem Neustart ist
 * jede Freigabe ungültig, und nichts ist dafür wiederanzulaufen.
 */

/** sha256 über UTF-8 als 64 Hex-Zeichen in Kleinbuchstaben. */
export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Schlüssel in Bytes — 32 Zufallsbytes je Hub-Lauf; ein kürzerer wird abgelehnt, nicht still akzeptiert. */
export function createHmacConsent(key: Uint8Array): SecondOpinionConsent {
  if (key.byteLength < 32) throw new Error("Schlüssel der Zweitmeinungs-Freigabe braucht mindestens 32 Bytes");
  const mac = (rumpf: string): Buffer => createHmac("sha256", key).update(rumpf, "utf8").digest();
  return {
    sign(claims, expiresAtMs) {
      const rumpf = consentRumpf(expiresAtMs, claims);
      return `${rumpf}.${mac(rumpf).toString("hex")}`;
    },
    verify(token) {
      const gelesen = liesConsent(token);
      if (!gelesen) return null;
      const gegeben = Buffer.from(token.slice(gelesen.rumpf.length + 1), "hex");
      const erwartet = mac(gelesen.rumpf);
      // Zeitkonstanter Vergleich — ein falscher MAC und ein fremder Schlüssel sind nicht unterscheidbar.
      if (gegeben.length !== erwartet.length || !timingSafeEqual(erwartet, gegeben)) return null;
      return { claims: gelesen.claims, expiresAtMs: gelesen.expiresAtMs };
    },
  };
}
