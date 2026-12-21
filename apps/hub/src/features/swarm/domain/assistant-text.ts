import { BLOB_HASH_PREFIX } from "@ancientvoid/contracts";

/** Hash-Anteil einer Blob-Referenz (`sha256:` + 64 Hex) — sonst `null`. */
export function blobHashFromRef(blobRef: string | null | undefined): string | null {
  const hash = blobRef?.startsWith(BLOB_HASH_PREFIX) ? blobRef.slice(BLOB_HASH_PREFIX.length) : null;
  return hash && /^[a-f0-9]{64}$/.test(hash) ? hash : null;
}

/** Ausgelagerte Assistent-Nachricht: JSON `{ text }` — fehlt der Text, `null`. */
export function unpackAssistantBlob(json: string): string | null {
  const text = (JSON.parse(json) as { text?: unknown }).text;
  return typeof text === "string" ? text : null;
}

/** Nicht jeder Harness schreibt payload.text (dummy: n/adapter) — die Event-Summary ist die ehrliche Ergebnisvorschau, nie erfunden. */
export function assistantText(raw: unknown, fromBlob: string | null, summary: string | undefined): string {
  return typeof raw === "string" ? raw : (fromBlob ?? summary ?? "(Assistant-Antwort ohne Text)");
}
