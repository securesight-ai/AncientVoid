import { createHash } from "node:crypto";

/** SHA-256 (Hex) über UTF-8 — die Auftrags-ID einer Einmalwahl bindet den Hash ihrer Anfrage (ADR-0155 §2). */
export function sha256Hex(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}
