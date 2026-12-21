#!/usr/bin/env node
// EPIC-P116 — die Versionsnummer wird nie von Hand gesetzt: `release:prepare` rechnet sie aus Git (wie `release:version`) und
// schreibt sie in die eine Quelle, das Wurzel-`package.json` (und dessen Eintrag im Lockfile). Die Workspace-Pakete behalten
// ihre interne Version; der Hub meldet die Release-Version (`HUB_VERSION`).
//
//   node scripts/release/prepare.mjs --check   Exit 1, wenn package.json ≠ berechnete Version (Tor vor `beta`)
//   node scripts/release/prepare.mjs --apply   schreibt die berechnete Version nach package.json und package-lock.json
//
// Ablauf: Release-PR mit diesem Befehl (Notation `. e release: …`, hebt selbst keine Stufe), danach `beta`.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { baseTag, next, readRange } from "./version.mjs";

/** Setzt die Version im Wurzel-package.json (erste "version"-Zeile) und im Lockfile (Kopf + packages[""]) — nur dort. */
export function withVersion(packageJson, lockfile, version) {
  const setFirst = (text, re) => { if (!re.test(text)) throw new Error("version-Zeile nicht gefunden"); return text.replace(re, `$1${version}$2`); };
  const re = /^(\s*"version":\s*")[^"]*(")/m;
  const lock = setFirst(lockfile, re); // Kopf des Lockfiles
  const afterRoot = lock.replace(/("packages":\s*\{\s*"":\s*\{[^}]*?"version":\s*")[^"]*(")/s, `$1${version}$2`);
  if (afterRoot === lock && !new RegExp(`"packages":\\s*\\{\\s*"":\\s*\\{[^}]*?"version":\\s*"${version.replace(/\./g, "\\.")}"`, "s").test(lock)) throw new Error('packages[""].version nicht gefunden');
  return { packageJson: setFirst(packageJson, re), lockfile: afterRoot };
}

export function currentVersion(packageJson) { return JSON.parse(packageJson).version; }

function main() {
  const base = baseTag();
  const { version, level } = next({ base, ...readRange(base) });
  const pkg = readFileSync("package.json", "utf8");
  const have = currentVersion(pkg);
  if (process.argv.includes("--apply")) {
    if (have === version) { console.log(`package.json steht schon auf ${version} — nichts zu tun.`); return; }
    const out = withVersion(pkg, readFileSync("package-lock.json", "utf8"), version);
    writeFileSync("package.json", out.packageJson);
    writeFileSync("package-lock.json", out.lockfile);
    console.log(`package.json: ${have} → ${version} (${level} seit ${base})`);
    return;
  }
  if (have !== version) { console.error(`release:prepare: package.json ${have}, berechnet ${version} (${level} seit ${base}) — erst „npm run release:prepare -- --apply“ in einem Release-PR.`); process.exit(1); }
  console.log(`release:prepare: package.json = ${version} (${level} seit ${base}) ✓`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (e) { console.error(`release:prepare: ${e.message}`); process.exit(1); }
}
