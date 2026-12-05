import { createHash } from "node:crypto";

// Test-PR zu AC-P106-1: ändert nur features/ (kein CODEOWNERS-Pfad), kein Verhalten.

/** Revision: Größe, mtime oder Inode — Austausch der Datei fällt auf (Kopie aus code/explorer). */
export function revisionOf(s: { size: number; mtimeMs: number; ino: number }): string {
  return createHash("sha1").update(`${s.size}:${s.mtimeMs}:${s.ino}`).digest("hex").slice(0, 16);
}
