#!/usr/bin/env node
/**
 * EPIC-P101 T101.8 — Umzugs-Codemod (Epic §3.4).
 * Verschiebt Dateien/Ordner per `git mv` nach einer Zuordnungstabelle und
 * schreibt relative Importe in src, test, scripts und e2e um
 * (TypeScript-Compiler-API, keine neue Abhängigkeit).
 *
 * Aufruf:
 *   node scripts/move-feature.mjs [--dry-run] [--root DIR] mapping.json
 *   node scripts/move-feature.mjs [--dry-run] [--root DIR] from::to [from::to ...]
 *
 * mapping.json: { "alter/pfad": "neuer/pfad", ... } oder
 *   { "moves": [{ "from": "...", "to": "..." }, ...] }
 *
 * Idempotent: zweiter Lauf mit derselben Tabelle ändert nichts.
 * Nach Rebase: Codemod neu ausführen statt Konflikte von Hand zu lösen.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

const SOURCE_EXT = /\.(?:[cm]?[jt]sx?)$/;
const RESOLVE_EXTS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".json"];

/** @typedef {{ from: string, to: string }} MovePair */
/** @typedef {{ oldRel: string, newRel: string }} FileMove */
/** @typedef {{ oldSpec: string, newSpec: string }} ImportChange */

/**
 * @param {string} p
 */
export function normRel(p) {
  return p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

/**
 * @param {unknown} raw
 * @returns {MovePair[]}
 */
export function parseMapping(raw) {
  if (raw == null) throw new Error("Zuordnungstabelle fehlt");
  if (Array.isArray(raw)) {
    return raw.map((e, i) => {
      if (!e || typeof e.from !== "string" || typeof e.to !== "string") {
        throw new Error(`moves[${i}]: from/to müssen Strings sein`);
      }
      return { from: normRel(e.from), to: normRel(e.to) };
    });
  }
  if (typeof raw === "object") {
    const obj = /** @type {Record<string, unknown>} */ (raw);
    if (Array.isArray(obj.moves)) return parseMapping(obj.moves);
    /** @type {MovePair[]} */
    const out = [];
    for (const [from, to] of Object.entries(obj)) {
      if (typeof to !== "string") throw new Error(`${from}: Ziel muss String sein`);
      out.push({ from: normRel(from), to: normRel(to) });
    }
    return out;
  }
  throw new Error("Zuordnungstabelle: Objekt oder Array erwartet");
}

/**
 * Relativen Import-Pfad aus fromDir → toFile (posix, immer mit ./ oder ../).
 * @param {string} fromDirRel
 * @param {string} toFileRel
 */
export function toImportSpecifier(fromDirRel, toFileRel) {
  const fromAbs = resolve("/", ...(normRel(fromDirRel || ".") === "." ? [] : normRel(fromDirRel).split("/")));
  const toAbs = resolve("/", ...normRel(toFileRel).split("/"));
  let rel = relative(fromAbs, toAbs).split(sep).join("/");
  if (!rel.startsWith(".")) rel = `./${rel}`;
  return rel;
}

/**
 * @param {string} root
 * @param {string} rel
 */
function absOf(root, rel) {
  const n = normRel(rel);
  return n === "" || n === "." ? resolve(root) : resolve(root, ...n.split("/"));
}

/**
 * @param {string} dir
 * @param {(rel: string) => void} visit
 * @param {string} [prefix]
 */
function walkFiles(dir, visit, prefix = "") {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === ".git") continue;
    const abs = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    const st = statSync(abs);
    if (st.isDirectory()) walkFiles(abs, visit, rel);
    else visit(rel.replace(/\\/g, "/"));
  }
}

/**
 * Join two posix-ish relative segments without resolving against the host FS.
 * @param {string} dirRel
 * @param {string} spec
 */
export function joinRel(dirRel, spec) {
  const base = normRel(dirRel || ".");
  const parts = (base === "." ? [] : base.split("/")).concat(spec.split("/"));
  /** @type {string[]} */
  const out = [];
  for (const p of parts) {
    if (p === "" || p === ".") continue;
    if (p === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else out.push("..");
    } else out.push(p);
  }
  return out.join("/");
}

/**
 * Expandiert Ordner-/Datei-Zuordnungen zu Dateipaaren.
 * @param {string} root
 * @param {MovePair[]} pairs
 * @returns {{ moves: FileMove[], skipped: FileMove[], errors: string[] }}
 */
export function expandFileMoves(root, pairs) {
  /** @type {FileMove[]} */
  const moves = [];
  /** @type {FileMove[]} */
  const skipped = [];
  /** @type {string[]} */
  const errors = [];

  for (const { from, to } of pairs) {
    const fromAbs = absOf(root, from);
    const toAbs = absOf(root, to);
    const fromExists = existsSync(fromAbs);
    const toExists = existsSync(toAbs);

    if (!fromExists && !toExists) {
      errors.push(`weder Quelle noch Ziel existiert: ${from} → ${to}`);
      continue;
    }

    if (fromExists && statSync(fromAbs).isDirectory()) {
      /** @type {string[]} */
      const files = [];
      walkFiles(fromAbs, (rel) => files.push(rel));
      if (files.length === 0) {
        const entry = { oldRel: from, newRel: to };
        if (toExists) skipped.push(entry);
        else moves.push(entry);
        continue;
      }
      for (const rel of files) {
        const oldRel = `${from}/${rel}`;
        const newRel = `${to}/${rel}`;
        if (existsSync(absOf(root, oldRel))) {
          if (existsSync(absOf(root, newRel))) {
            errors.push(`Konflikt: ${oldRel} und ${newRel} existieren beide`);
          } else moves.push({ oldRel, newRel });
        } else if (existsSync(absOf(root, newRel))) {
          skipped.push({ oldRel, newRel });
        }
      }
      // Idempotent: Quelle weg, Zielbaum da → alle Dateien unter to als skipped
      continue;
    }

    // Quelle fehlt, Ziel ist Ordner (nach Directory-Move)
    if (!fromExists && toExists && statSync(toAbs).isDirectory()) {
      /** @type {string[]} */
      const files = [];
      walkFiles(toAbs, (rel) => files.push(rel));
      for (const rel of files) {
        skipped.push({ oldRel: `${from}/${rel}`, newRel: `${to}/${rel}` });
      }
      continue;
    }

    if (fromExists && toExists) {
      errors.push(`Konflikt: ${from} und ${to} existieren beide`);
      continue;
    }
    if (!fromExists && toExists) {
      skipped.push({ oldRel: from, newRel: to });
      continue;
    }
    moves.push({ oldRel: from, newRel: to });
  }

  return { moves, skipped, errors };
}

/**
 * @param {FileMove[]} moves
 * @param {FileMove[]} [skipped]
 */
export function buildRemap(moves, skipped = []) {
  /** @type {Map<string, string>} */
  const remap = new Map();
  /** @type {Map<string, string>} */
  const reverse = new Map();
  for (const m of [...moves, ...skipped]) {
    const oldN = normRel(m.oldRel);
    const newN = normRel(m.newRel);
    remap.set(oldN, newN);
    reverse.set(newN, oldN);
  }
  return { remap, reverse };
}

/**
 * @param {string} relPosix
 */
export function isRewriteScope(relPosix) {
  const p = normRel(relPosix);
  if (p === "scripts" || p.startsWith("scripts/")) return true;
  if (p === "e2e" || p.startsWith("e2e/")) return true;
  const parts = p.split("/");
  return parts.includes("src") || parts.includes("test");
}

/**
 * @param {string} root
 * @returns {string[]}
 */
export function listRewriteFiles(root) {
  /** @type {string[]} */
  const out = [];
  for (const top of ["apps", "packages", "scripts", "e2e"]) {
    const abs = join(root, top);
    if (!existsSync(abs)) continue;
    walkFiles(abs, (rel) => {
      const full = `${top}/${rel}`.replace(/\\/g, "/");
      if (!SOURCE_EXT.test(full)) return;
      if (!isRewriteScope(full)) return;
      out.push(full);
    });
  }
  return out.sort();
}

/**
 * Kandidaten für einen Specifier (mit/ohne Endung, Index).
 * @param {string} joined
 */
function specifierCandidates(joined) {
  const n = normRel(joined);
  /** @type {string[]} */
  const candidates = [n];
  if (!SOURCE_EXT.test(n) && !n.endsWith(".json")) {
    for (const ext of RESOLVE_EXTS) candidates.push(n + ext);
    for (const ext of RESOLVE_EXTS) candidates.push(`${n}/index${ext}`);
  }
  return candidates;
}

/**
 * Mathematische Auflösung ohne Existenzprüfung; erste Kandidat mit bekannter Endung
 * oder der Rohpfad.
 * @param {string} fromDirRel
 * @param {string} spec
 */
export function resolveSpecifierPath(fromDirRel, spec) {
  if (!spec.startsWith(".")) return null;
  const joined = joinRel(fromDirRel, spec);
  const candidates = specifierCandidates(joined);
  if (SOURCE_EXT.test(spec) || spec.endsWith(".json")) return candidates[0];
  // Ohne Endung: bevorzugen .ts-Kandidat für Pfadarithmetik
  return candidates.find((c) => c.endsWith(".ts")) ?? candidates[0];
}

/**
 * @param {string} source
 * @param {string} filePath
 * @returns {{ pos: number, end: number, spec: string, quote: string }[]}
 */
export function collectRelativeImportLiterals(source, filePath) {
  const kind = filePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : filePath.endsWith(".jsx")
      ? ts.ScriptKind.JSX
      : filePath.endsWith(".ts") || filePath.endsWith(".mts") || filePath.endsWith(".cts")
        ? ts.ScriptKind.TS
        : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.ESNext, true, kind);
  /** @type {{ pos: number, end: number, spec: string, quote: string }[]} */
  const out = [];

  /** @param {ts.Node} node */
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      pushLit(node.moduleSpecifier);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      pushLit(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };

  /** @param {ts.StringLiteral} lit */
  function pushLit(lit) {
    const spec = lit.text;
    if (!spec.startsWith(".")) return;
    const raw = source.slice(lit.getStart(sf), lit.getEnd());
    const quote = raw[0] === "'" ? "'" : '"';
    out.push({ pos: lit.getStart(sf), end: lit.getEnd(), spec, quote });
  }

  visit(sf);
  return out.sort((a, b) => a.pos - b.pos);
}

/**
 * @param {string} originalSpec
 * @param {string} newSpec
 */
function matchExtensionStyle(originalSpec, newSpec) {
  const origHasExt = SOURCE_EXT.test(originalSpec) || originalSpec.endsWith(".json");
  if (origHasExt) return newSpec;
  return newSpec.replace(SOURCE_EXT, "").replace(/\.json$/, "");
}

/**
 * Mappt einen alten Zielpfad auf den neuen (Datei oder Präfix eines verschobenen Ordners).
 * @param {string} targetRel
 * @param {Map<string, string>} remap
 */
export function mapTarget(targetRel, remap) {
  const n = normRel(targetRel);
  if (remap.has(n)) return remap.get(n);
  // Präfix: packages/core/src/modules/vault/x.ts bei Move vault→features/vault
  let best = null;
  for (const [from, to] of remap) {
    if (n === from || n.startsWith(`${from}/`)) {
      const mapped = to + n.slice(from.length);
      if (!best || from.length > best.fromLen) best = { mapped, fromLen: from.length };
    }
  }
  return best ? best.mapped : n;
}

/**
 * Schreibt relative Importe um. Idempotent:
 * Specs werden gegen oldRel und newRel geprüft; schon korrekte bleiben.
 *
 * @param {object} opts
 * @param {string} opts.source
 * @param {string} opts.filePath — nur für TS-ScriptKind
 * @param {string} opts.oldRel — logische Lage vor dem Move
 * @param {string} opts.newRel — logische Lage nach dem Move
 * @param {Map<string, string>} opts.remap
 * @param {(rel: string) => boolean} [opts.exists] — nur setzen, wenn die Datei schon am Ziel liegt
 */
export function rewriteSourceImports(opts) {
  const { source, filePath, oldRel, newRel, remap, exists } = opts;
  const literals = collectRelativeImportLiterals(source, filePath);
  /** @type {ImportChange[]} */
  const changes = [];
  if (literals.length === 0) return { source, changes };

  const oldDir = dirname(normRel(oldRel)).replace(/\\/g, "/");
  const newDir = dirname(normRel(newRel)).replace(/\\/g, "/");
  const oldDirRel = oldDir === "." ? "" : oldDir;
  const newDirRel = newDir === "." ? "" : newDir;

  const pieces = [];
  let last = 0;

  for (const lit of literals) {
    const desiredFromNew = desiredSpec(lit.spec, oldDirRel, newDirRel, remap, exists);
    if (desiredFromNew == null || desiredFromNew === lit.spec) continue;
    changes.push({ oldSpec: lit.spec, newSpec: desiredFromNew });
    pieces.push(source.slice(last, lit.pos), `${lit.quote}${desiredFromNew}${lit.quote}`);
    last = lit.end;
  }
  if (changes.length === 0) return { source, changes };
  pieces.push(source.slice(last));
  return { source: pieces.join(""), changes };
}

/**
 * Berechnet den Specifier, der von newDir aus auf das (ggf. verschobene) Ziel zeigt.
 * Idempotent: zeigt der Spec von newDir und oldDir nach Remap auf dasselbe Ziel
 * und der Specifier von newDir ist schon korrekt, bleibt er unverändert.
 * Sonst gewinnt die oldDir-Interpretation (Inhalt noch „vor dem Rewrite“).
 * @param {string} spec
 * @param {string} oldDirRel
 * @param {string} newDirRel
 * @param {Map<string, string>} remap
 * @param {(rel: string) => boolean} [exists] Datei liegt schon am Ziel: Spec, der von newDir
 *   aus auf eine vorhandene Datei zeigt, ist schon korrekt (zweiter Lauf).
 */
function desiredSpec(spec, oldDirRel, newDirRel, remap, exists) {
  const asOld = resolveSpecifierPath(oldDirRel, spec);
  const asNew = resolveSpecifierPath(newDirRel, spec);
  const finalFromOld = asOld ? mapTarget(asOld, remap) : null;
  const finalFromNew = asNew ? mapTarget(asNew, remap) : null;

  if (exists && normRel(oldDirRel || ".") !== normRel(newDirRel || ".") && asNew && exists(asNew)) {
    return null;
  }

  /** @param {string} target */
  const expectFromNew = (target) =>
    matchExtensionStyle(spec, toImportSpecifier(newDirRel || ".", target));

  // Datei selbst unbewegt: nur Ziel-Remap
  if (normRel(oldDirRel || ".") === normRel(newDirRel || ".")) {
    if (!finalFromOld) return null;
    return expectFromNew(finalFromOld);
  }

  // Beide Interpretationen landen auf demselben Final-Ziel → Spec schon neu oder Zufall,
  // der von newDir aus ohnehin stimmt.
  if (
    finalFromOld &&
    finalFromNew &&
    normRel(finalFromOld) === normRel(finalFromNew)
  ) {
    return expectFromNew(finalFromOld);
  }

  // Inhalt noch relativ zur alten Lage (Normalfall vor/beim ersten Rewrite)
  if (finalFromOld) return expectFromNew(finalFromOld);
  if (finalFromNew) return expectFromNew(finalFromNew);
  return null;
}

/**
 * @param {string} root
 * @param {string} fromRel
 * @param {string} toRel
 * @param {{ useGit?: boolean }} [opts]
 */
export function performMove(root, fromRel, toRel, opts = {}) {
  const useGit = opts.useGit !== false;
  const toAbs = absOf(root, toRel);
  mkdirSync(dirname(toAbs), { recursive: true });
  if (useGit) {
    try {
      execFileSync("git", ["mv", fromRel, toRel], { cwd: root, stdio: "pipe" });
      return;
    } catch {
      // untracked → rename
    }
  }
  renameSync(absOf(root, fromRel), toAbs);
}

/**
 * @param {string[]} argv
 * @param {string} [defaultRoot]
 */
export function parseArgs(argv, defaultRoot = REPO) {
  let dryRun = false;
  let root = defaultRoot;
  /** @type {string[]} */
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--dry-run") dryRun = true;
    else if (a === "--root") root = resolve(argv[++i] ?? "");
    else if (a.startsWith("-")) throw new Error(`unbekanntes Flag: ${a}`);
    else rest.push(a);
  }
  if (rest.length === 0) {
    throw new Error(
      "usage: node scripts/move-feature.mjs [--dry-run] [--root DIR] mapping.json | from::to...",
    );
  }
  /** @type {MovePair[]} */
  let pairs;
  if (rest.length === 1 && rest[0].endsWith(".json")) {
    const p = existsSync(rest[0]) ? rest[0] : resolve(root, rest[0]);
    pairs = parseMapping(JSON.parse(readFileSync(p, "utf8")));
  } else {
    pairs = rest.map((tok) => {
      const idx = tok.indexOf("::");
      if (idx < 0) throw new Error(`Zuordnung erwartet from::to, got: ${tok}`);
      return { from: normRel(tok.slice(0, idx)), to: normRel(tok.slice(idx + 2)) };
    });
  }
  return { dryRun, root, pairs };
}

/**
 * @param {object} opts
 * @param {string} opts.root
 * @param {MovePair[]} opts.pairs
 * @param {boolean} [opts.dryRun]
 * @param {boolean} [opts.useGit]
 * @param {(line: string) => void} [opts.log]
 */
export function runMoveFeature(opts) {
  const { root, pairs, dryRun = false, useGit = true, log = console.log } = opts;
  const { moves, skipped, errors } = expandFileMoves(root, pairs);
  if (errors.length) {
    for (const e of errors) log(`error: ${e}`);
    return { ok: false, moved: 0, rewritten: 0, moves, skipped, errors };
  }

  const { remap, reverse } = buildRemap(moves, skipped);

  // Alle Dateien, die Importe haben könnten (aktuell auf Disk)
  const diskFiles = listRewriteFiles(root);

  /** @type {{ diskRel: string, oldRel: string, newRel: string, next: string, changes: ImportChange[] }[]} */
  const pending = [];

  for (const diskRel of diskFiles) {
    const n = normRel(diskRel);
    let oldRel;
    let newRel;
    if (reverse.has(n)) {
      // Datei liegt schon am Ziel
      oldRel = reverse.get(n);
      newRel = n;
    } else if (remap.has(n)) {
      oldRel = n;
      newRel = remap.get(n);
    } else {
      oldRel = n;
      newRel = n;
    }

    const source = readFileSync(absOf(root, diskRel), "utf8");
    const { source: next, changes } = rewriteSourceImports({
      source,
      filePath: diskRel,
      oldRel,
      newRel,
      remap,
      exists: reverse.has(n) ? (rel) => existsSync(absOf(root, rel)) : undefined,
    });
    if (changes.length === 0) continue;
    pending.push({ diskRel, oldRel, newRel, next, changes });
  }

  if (dryRun) {
    for (const m of moves) log(`dry-run mv ${m.oldRel} → ${m.newRel}`);
    for (const m of skipped) log(`dry-run skip (bereits am Ziel) ${m.oldRel} → ${m.newRel}`);
    for (const p of pending) {
      for (const c of p.changes) log(`dry-run rewrite ${p.diskRel}: ${c.oldSpec} → ${c.newSpec}`);
    }
    const rewritten = pending.reduce((n, p) => n + p.changes.length, 0);
    log(`dry-run: ${moves.length} Moves, ${skipped.length} übersprungen, ${rewritten} Import-Änderungen`);
    return { ok: true, moved: moves.length, rewritten, moves, skipped, errors: [], dryRun: true };
  }

  // 1) Importe an aktueller Disk-Lage umschreiben
  for (const p of pending) {
    writeFileSync(absOf(root, p.diskRel), p.next);
  }

  // 2) Verschieben
  let moved = 0;
  for (const m of moves) {
    if (!existsSync(absOf(root, m.oldRel))) continue;
    performMove(root, m.oldRel, m.newRel, { useGit });
    moved += 1;
    log(`mv ${m.oldRel} → ${m.newRel}`);
  }

  const rewritten = pending.reduce((n, p) => n + p.changes.length, 0);
  log(`fertig: ${moved} Moves, ${skipped.length} übersprungen, ${rewritten} Import-Änderungen`);
  return { ok: true, moved, rewritten, moves, skipped, errors: [], dryRun: false };
}

function main() {
  try {
    const { dryRun, root, pairs } = parseArgs(process.argv.slice(2));
    const result = runMoveFeature({ root, pairs, dryRun, useGit: true });
    process.exit(result.ok ? 0 : 1);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(2);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
