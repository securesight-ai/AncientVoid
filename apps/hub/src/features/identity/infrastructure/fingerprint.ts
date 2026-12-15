import { createHash } from "node:crypto";

/** SHA-256 (hex) der JSON-Form einer Authentifizierungsantwort — Fingerabdruck des Geräts im Verlauf. */
export const responseFingerprint = (response: unknown): string => createHash("sha256").update(JSON.stringify(response)).digest("hex");
