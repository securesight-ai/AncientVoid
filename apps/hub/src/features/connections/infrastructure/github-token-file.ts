/**
 * EPIC-P112 T112.19 — GitHub-Token-Datei (ADR-0094) hinter dem ConnectionsApi-Port.
 * Presentation sieht kein node:fs.
 */
import { chmodSync, closeSync, existsSync, openSync, readFileSync, writeSync } from "node:fs";
import type { GithubTokenStatus } from "../application/api.ts";

/** Erste Zeile nicht leer → Token gilt als vorhanden (write-only, nie zurückgeben). */
export function githubTokenStatus(tokenFile: string | null): GithubTokenStatus {
  if (tokenFile === null) return { tokenFile: null, present: false };
  const present = existsSync(tokenFile) && readFileSync(tokenFile, "utf8").split("\n", 1)[0]!.trim().length > 0;
  return { tokenFile, present };
}

/** Schreibt nur die erste Zeile, Mode 0600 — angehängte Zeilen fallen weg. */
export function writeGithubToken(tokenFile: string, token: string): void {
  const first = token.split("\n", 1)[0]!.trim();
  const fd = openSync(tokenFile, "w", 0o600);
  try {
    writeSync(fd, `${first}\n`);
  } finally {
    closeSync(fd);
  }
  chmodSync(tokenFile, 0o600);
}
