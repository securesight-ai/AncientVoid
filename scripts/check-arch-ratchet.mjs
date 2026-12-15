#!/usr/bin/env node
/**
 * EPIC-P112 T112.110 — Sperrklinke „Baselines sind weg“: die drei Ausnahmelisten der Architektur
 * (bekannte dependency-cruiser-Verstöße, ESLint-Unterdrückungen, max-lines-Ausnahmen) sind gelöscht.
 * Eine neue Ausnahme heißt: die Datei erscheint wieder — das ist rot. Wer eine Regel nicht erfüllt,
 * ändert den Code, nicht eine Liste. (Vorher: Sperrklinke „Einträge schrumpfen nur“, T101.4/T112.2.)
 *
 * Aufruf: node scripts/check-arch-ratchet.mjs [--json]
 */
import { existsSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

/** Dateien, die es nicht mehr geben darf. */
export const GONE = Object.freeze([
  ".dependency-cruiser-known-violations.json",
  "eslint-suppressions.json",
  ".max-lines-exceptions.json",
]);

/** @param {{ root?: string, gone?: readonly string[] }} [opts] */
export function checkBaselinesGone({ root = REPO, gone = GONE } = {}) {
  const present = gone.filter((rel) => existsSync(join(root, rel)));
  return {
    ok: present.length === 0,
    present,
    detail:
      present.length === 0
        ? `keine Baseline-Datei (${gone.length} geprüft)`
        : `Baseline-Datei(en) wieder da: ${present.join(", ")} — Regel erfüllen statt Ausnahme eintragen`,
  };
}

function main() {
  const result = checkBaselinesGone();
  if (process.argv.includes("--json")) console.log(JSON.stringify(result));
  else console.log(`check:arch-ratchet: ${result.ok ? "OK" : "ROT"} — ${result.detail}`);
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
