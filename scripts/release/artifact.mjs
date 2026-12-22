#!/usr/bin/env node
// EPIC-P116 T116.6 — Build-Artefakt: PWA zweimal bauen, die Bäume vergleichen (AC-P116-4), Hub-Quellpaket
// (git archive, deterministisch) und ein Manifest mit SHA-256 je Datei schreiben. Veröffentlicht nichts.
//   node scripts/release/artifact.mjs --out <verzeichnis>
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** { "relativer/pfad": sha256 } — sortiert, mit `/` als Trenner. */
export function hashTree(dir) {
  const files = {};
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else files[relative(dir, p).split("\\").join("/")] = sha256(readFileSync(p)); } };
  walk(dir);
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** Abweichende, fehlende und zusätzliche Dateien zweier Hash-Bäume. */
export function diffTrees(a, b) {
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return names.filter((n) => a[n] !== b[n]).map((n) => `${n}: ${a[n] ? (b[n] ? "Inhalt verschieden" : "fehlt im zweiten Bau") : "fehlt im ersten Bau"}`);
}

/** Kein Wanduhr-Feld: dieselben Eingaben ergeben byte-gleiche Manifeste. */
export function buildManifest({ sha, version, builtAt, pwaFiles, hub, contracts, contractsPackage }) {
  return JSON.stringify({ schemaVersion: 1, sha, version, builtAt, contracts, ...(contractsPackage ? { contractsPackage } : {}), pwa: { files: pwaFiles }, hub }, null, 2) + "\n";
}

/** Wächter-Fakten, die die Verträglichkeitsprüfung (compat.mjs) braucht: DB-Schema, Routeninventar, Tour-Protokoll. */
export function contractFacts(read) {
  const tour = /tourProtocol:\s*(\d+)/.exec(read("apps/pwa/vite.config.ts"))?.[1];
  if (!tour) throw new Error("tourProtocol in apps/pwa/vite.config.ts nicht gefunden");
  return { dbSchemaSha256: sha256(read("apps/hub/test/fixtures/db-schema.sql")), routeInventorySha256: sha256(read("apps/hub/test/fixtures/route-inventory.txt")), tourProtocol: Number(tour) };
}

/**
 * T116.8 — `@ancientvoid/contracts` als versionierte Datei (statt `file:../AncientVoid/…` in VoidWarden): ein Tarball mit der
 * Release-Version, **gebaut** (`dist/*.js` + `*.d.ts`, ohne Tests): Node entfernt in `node_modules` keine TypeScript-Typen
 * (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING) — ein Tarball mit `.ts`-Quellen wäre für Verbraucher unbenutzbar (v1.1.0, behoben
 * in 1.1.1). Deterministisch (tsc-Ausgabe ohne Zeitstempel, npm setzt feste Zeitstempel). Gibt { file, sha256 } zurück.
 */
export function packContracts({ repoRoot = ".", version, out }) {
  const tmp = mkdtempSync(join(tmpdir(), "av-contracts-"));
  try {
    const root = resolve(repoRoot);
    const src = join(root, "packages/contracts");
    const stage = join(tmp, "contracts");
    cpSync(join(src, "src"), join(stage, "src"), { recursive: true, filter: (p) => !/\.test\.ts$/.test(p) });
    const pkg = JSON.parse(readFileSync(join(src, "package.json"), "utf8"));
    // Übersetzen: ESM (`type: module`), relative `.ts`-Importe werden zu `.js`; zod und @types kommen aus dem Wurzel-node_modules.
    writeFileSync(join(stage, "package.json"), '{"type":"module"}\n');
    symlinkSync(join(root, "node_modules"), join(stage, "node_modules"), "dir");
    const files = [];
    const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith(".ts")) files.push(f); } };
    walk(join(stage, "src"));
    execFileSync(join(root, "node_modules/.bin/tsc"), ["--outDir", "dist", "--rootDir", "src", "--module", "nodenext", "--moduleResolution", "nodenext", "--target", "es2023", "--lib", "es2023", "--declaration", "--rewriteRelativeImportExtensions", "--skipLibCheck", "--strict", "--types", "node", ...files.sort()], { cwd: stage, stdio: ["ignore", "pipe", "inherit"] });
    // `tsc` lässt in den Deklarationen `.ts`-Endungen stehen; Verbraucher lösen dort `.js` auf.
    const fix = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) fix(f); else if (f.endsWith(".d.ts")) writeFileSync(f, readFileSync(f, "utf8").replace(/(from\s+|import\()(["'])(\.{1,2}\/[^"']*)\.ts\2/g, "$1$2$3.js$2")); } };
    fix(join(stage, "dist"));
    rmSync(join(stage, "src"), { recursive: true }); rmSync(join(stage, "node_modules"));
    const exportsMap = Object.fromEntries(Object.entries(pkg.exports).map(([k, v]) => { const base = String(v).replace(/^\.\/src\//, "./dist/").replace(/\.ts$/, ""); return [k, { types: `${base}.d.ts`, default: `${base}.js` }]; }));
    const { scripts: _scripts, ...rest } = pkg;
    writeFileSync(join(stage, "package.json"), JSON.stringify({ ...rest, version, exports: exportsMap, files: ["dist"] }, null, 2) + "\n");
    out = resolve(out); // `npm pack` läuft im Staging-Ordner: ein relativer Zielpfad liefe dort ins Leere
    mkdirSync(out, { recursive: true });
    const packed = execFileSync("npm", ["pack", "--silent", "--pack-destination", out], { cwd: stage, encoding: "utf8" }).trim().split("\n").at(-1);
    const file = `ancientvoid-contracts-${version}.tgz`;
    if (packed !== file) renameSync(join(out, packed), join(out, file));
    return { file, sha256: sha256(readFileSync(join(out, file))) };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/**
 * Hub-Paket: Quelle aus `git archive` + gebaute PWA (`apps/pwa/dist`) + `release.json` (Stand ohne `.git`, vom Hub gelesen).
 * Byte-gleich bei jedem Bau: sortierte Einträge, fester Zeitstempel (Commit), feste Besitzer und Rechte, `gzip -n`.
 */
export function packHub({ repoRoot = ".", sha, version, builtAt, pwaDir }) {
  const tmp = mkdtempSync(join(tmpdir(), "av-hub-"));
  try {
    const stage = join(tmp, "stage");
    mkdirSync(stage, { recursive: true });
    const src = execFileSync("git", ["archive", "--format=tar", "--prefix=ancientvoid/", "HEAD"], { cwd: repoRoot, maxBuffer: 1 << 30 });
    execFileSync("tar", ["-x", "-C", stage], { input: src, maxBuffer: 1 << 30 });
    writeFileSync(join(stage, "ancientvoid", "release.json"), JSON.stringify({ sha, version, dirty: false, builtAt }, null, 2) + "\n");
    cpSync(pwaDir, join(stage, "ancientvoid", "apps/pwa/dist"), { recursive: true });
    const epoch = Math.floor(new Date(builtAt).getTime() / 1000);
    const tar = execFileSync("tar", ["--sort=name", `--mtime=@${epoch}`, "--owner=0", "--group=0", "--numeric-owner", "--mode=u+rw,go=u-w", "--format=gnu", "-C", stage, "-cf", "-", "ancientvoid"], { maxBuffer: 1 << 30 });
    return execFileSync("gzip", ["-n", "-9"], { input: tar, maxBuffer: 1 << 30 });
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...opts });

function main() {
  const out = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null;
  if (!out) { console.error("Aufruf: artifact.mjs --out <verzeichnis>"); process.exit(2); }
  if (run("git", ["status", "--porcelain"]).trim()) { console.error("Arbeitsbaum nicht sauber — ein Artefakt wird nur aus einem Commit gebaut."); process.exit(1); }
  const sha = run("git", ["rev-parse", "HEAD"]).trim();
  const builtAt = new Date(run("git", ["show", "-s", "--format=%cI", "HEAD"]).trim()).toISOString();
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const tmp = mkdtempSync(join(tmpdir(), "av-artifact-"));
  try {
    const trees = [1, 2].map((i) => { const dir = join(tmp, `pwa-${i}`); run("npm", ["-w", "@ancientvoid/pwa", "run", "build", "--", "--outDir", dir, "--emptyOutDir"]); return { dir, files: hashTree(dir) }; });
    const diff = diffTrees(trees[0].files, trees[1].files);
    if (diff.length) { console.error(`Zwei Bauten desselben Commits unterscheiden sich (${diff.length}):\n${diff.slice(0, 20).join("\n")}`); process.exit(1); }
    rmSync(out, { recursive: true, force: true });
    mkdirSync(join(out, "pwa"), { recursive: true });
    cpSync(trees[0].dir, join(out, "pwa"), { recursive: true });
    const hubFile = `ancientvoid-hub-${sha.slice(0, 12)}.tar.gz`;
    const gz = packHub({ sha, version, builtAt, pwaDir: trees[0].dir });
    writeFileSync(join(out, hubFile), gz);
    const contractsPackage = packContracts({ version, out });
    writeFileSync(join(out, "manifest.json"), buildManifest({ contractsPackage, sha, version, builtAt, pwaFiles: trees[0].files, hub: { file: hubFile, sha256: sha256(gz) }, contracts: contractFacts((p) => readFileSync(p)) }));
    console.log(`Artefakt ${version} @ ${sha.slice(0, 12)}: ${Object.keys(trees[0].files).length} PWA-Dateien, ${hubFile}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
