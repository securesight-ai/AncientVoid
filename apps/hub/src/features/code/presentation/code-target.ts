import type { AttachmentRecord, WorkspaceIdentity } from "@ancientvoid/contracts";
import { dirname, resolve } from "node:path";

/**
 * EPIC-P112 T112.29: gemeinsames Ziel für Code-Viewer- und Session-Routen.
 */
export interface CodeTarget {
  root: string;
  identity: WorkspaceIdentity;
  base: string | null;
  /** EPIC-P92: ein Anhang als Datei — Wurzel ist der Anhang-Speicher, `path` muss die Id sein. */
  attachment?: AttachmentRecord;
}

/** Mit `attachment=` gemeint: nur die Lese-Wege des Betrachters (meta, range, line, find, raw, archive, office), kein Baum und keine Diagnose. */
export const ATTACHMENT_ROUTES = new Set([
  "/api/code/meta",
  "/api/code/range",
  "/api/code/line",
  "/api/code/find",
  "/api/code/raw",
  "/api/code/archive",
  "/api/code/office",
]);

/** BUG-0299: Bei einem Anhang ist die Id die Revision (wie in meta und raw). */
export function erwartetRevision(t: CodeTarget, dateiRevision: string): string {
  return t.attachment?.id ?? dateiRevision;
}

/** EPIC-P92: bei einem Anhang-Ziel ist nur die Id selbst der Pfad. */
export function anhangPfad(t: CodeTarget, pfad: string): boolean {
  return !t.attachment || pfad === t.attachment.id;
}

export type AttachmentLookup = {
  bySource(sessionId: string, path: string): AttachmentRecord | undefined;
};

/** BUG-0301 (EPIC-P92 §3.7): Relatives Geschwisterkind eines Markdown-Anhangs. */
export function anhangZiel(t: CodeTarget, pfad: string, attachments: AttachmentLookup | undefined): AttachmentRecord | null {
  if (!t.attachment) return null;
  if (pfad === t.attachment.id) return t.attachment;
  const quelle = t.attachment.source;
  if (!quelle || /^[a-z][a-z0-9+.-]*:/i.test(pfad) || pfad.startsWith("/") || pfad.includes("\\") || pfad.includes("\0")) return null;
  const auf = resolve("/", dirname(quelle.path), pfad).slice(1);
  if (!auf || auf.startsWith("../")) return null;
  return attachments?.bySource(quelle.sessionId, auf) ?? null;
}
