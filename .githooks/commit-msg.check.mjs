// Checks the commit summary against docs/commit-notation.md.
// sh-Wrapper .githooks/commit-msg ruft dieses Modul — der Weg über eine
// echte .mjs-Datei hält Entire's <name>.pre-entire-Chaining intakt
// (Node-ESM lädt keine unbekannten Dateiendungen; BUG-Fund 2026-11-28).
import { readFileSync } from "node:fs";
import { checkSubject } from "../scripts/commit-notation.mjs";

const subject = readFileSync(process.argv[2], "utf8")
  .split("\n")
  .find((line) => line.trim() && !line.startsWith("#"));
const problem = subject === undefined ? "leere Commit-Nachricht" : checkSubject(subject.trim());
if (problem) {
  console.error(`commit-msg: ${problem}`);
  process.exit(1);
}
