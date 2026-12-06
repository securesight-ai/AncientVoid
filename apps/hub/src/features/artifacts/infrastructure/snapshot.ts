import { readFile } from "node:fs/promises";
import { MAX_ATTACHMENT_BYTES } from "@ancientvoid/contracts";
import type { AnhangAblage, OrdnerDateien } from "../application/ports.ts";

/**
 * EPIC-P92 (ADR-0130): ein Ergebnis dauerhaft in den Anhang-Speicher sichern. Der Hub
 * liest dafür nur Dateien im Arbeitsordner der eigenen Session; Schlüsseldateien und
 * alles über der Anhangsgrenze bleiben draußen — mit Grund, nicht still.
 */

type SnapshotError = "secret" | "too_large" | "missing";
export type SnapshotResult = { attachmentId: string } | { error: SnapshotError; detail: string };

export interface SnapshotInput {
  attachments: AnhangAblage;
  /** EPIC-P106 T106.17: Arbeitsordner-Port (core-Modul `code`), gebunden in composition/artifacts.ts. */
  files: OrdnerDateien;
  sessionId: string;
  root: string;
  /** Relativer Pfad im Arbeitsordner. */
  path: string;
  name?: string;
}

/** Dateien, die nie in den Hub-Speicher wandern: Umgebung mit Geheimnissen, private Schlüssel, Schlüsselbünde, Zugangsdaten. */
const SECRET = /(^|\/)(\.env(\..*)?|\.netrc|\.pgpass|\.htpasswd|id_(rsa|dsa|ecdsa|ed25519)|credentials?(\..*)?|secrets?(\..*)?)$|\.(pem|key|p12|pfx|kdbx)$/i;

function isSecretPath(path: string): boolean {
  return SECRET.test(path.trim());
}

export async function snapshotArtifact(input: SnapshotInput): Promise<SnapshotResult> {
  if (isSecretPath(input.path)) return { error: "secret", detail: "Schlüsseldatei — wird nicht gesichert" };
  const file = await input.files.resolveFile(input.root, input.path);
  if (!file) return { error: "missing", detail: "Datei nicht mehr im Arbeitsordner" };
  if (file.size > MAX_ATTACHMENT_BYTES) return { error: "too_large", detail: `Größer als ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB — bleibt nur im Arbeitsordner` };
  const bytes = await readFile(file.real);
  const name = input.name ?? file.rel.split("/").pop() ?? file.rel;
  const record = await input.attachments.save(bytes, name, input.files.mimeOf(name).mime, { origin: "agent", sessionId: input.sessionId, path: file.rel, extract: false });
  return { attachmentId: record.id };
}
