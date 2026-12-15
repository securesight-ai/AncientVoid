#!/usr/bin/env node
/**
 * EPIC-P101 T101.7 / P112 T112.2 — max-lines mit Ausnahmeliste und Sperrklinke.
 * Grenze: 400 Zeilen für `.ts`, 300 für `.tsx` (alle Zeilen, inkl. Leer/Kommentar).
 * i18n-Texte (Pfade unter i18n/de, i18n/en sowie i18n/de.ts und i18n/en.ts) sind ausgenommen.
 * Neue Verstöße und Wachstum einer Ausnahme-Datei sind rot; die Ausnahmeliste
 * darf gegenüber `origin/main` nur schrumpfen, nie wachsen. Jeder Ausnahmewert
 * muss dem Ist-Wert gleichen (Datei weg / unter Limit / Drift = rot).
 *
 * Aufruf:
 *   node scripts/check-max-lines.mjs [--ref origin/main] [--json]
 *   node scripts/check-max-lines.mjs --write-exceptions
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const EXCEPTIONS_REL = ".max-lines-exceptions.json";
const DEFAULT_REF = "origin/main";

export const LIMITS = Object.freeze({ ".ts": 400, ".tsx": 300 });

/** D7 (T101.33): härtere Limits ohne Ausnahmeliste. */
export const DI_LIMITS = Object.freeze({
  composition: 150,
  main: 200,
});

const SCAN_ROOTS = ["apps", "packages"];
const SKIP_DIR_NAMES = new Set([
  "node_modules",
  "dist",
  "test-results",
  "playwright-report",
  ".cache",
  "data",
]);

/**
 * i18n-Textdateien (Locale-Payloads und generierte Feature-i18n.ts), nicht die Laufzeit unter i18n/index.ts.
 * @param {string} relPosix
 */
export function isI18nTextPath(relPosix) {
  // T112.104: generierte Feature-Texte (i18n-feature-gen.mjs) liegen als i18n.ts im Feature bzw. in app/.
  if (/^apps\/pwa\/src\/(?:features\/[^/]+|app)\/i18n\.ts$/.test(relPosix)) return true;
  const parts = relPosix.split("/");
  const i18n = parts.indexOf("i18n");
  if (i18n < 0) return false;
  const after = parts.slice(i18n + 1);
  if (after.some((p) => p === "de" || p === "en")) return true;
  const base = parts[parts.length - 1];
  return base === "de.ts" || base === "en.ts";
}

/**
 * @param {string} text
 */
export function countLines(text) {
  if (text === "") return 0;
  // Trailing newline does not add an empty extra line for max-lines purposes
  // (matches typical `wc -l` / ESLint max-lines on files that end with \n).
  return text.endsWith("\n") ? text.slice(0, -1).split("\n").length : text.split("\n").length;
}

/**
 * D7-Hartlimit: composition/** → 150; hub main.ts → 200 nur mit Composition-Root.
 * @param {string} relPosix
 * @param {{ compositionExists?: boolean }} [opts]
 * @returns {number | null}
 */
export function diHardLimitForPath(relPosix, opts = {}) {
  // T101.34: transitional dump of pre-feature wiring; shrinks as features
  // migrate into composition/<f>.ts. Not on the Ausnahmeliste (D7) — named carve-out.
  if (relPosix === "apps/hub/src/composition/legacy.ts") return null;
  const parts = relPosix.split("/");
  const comp = parts.indexOf("composition");
  if (
    comp >= 2 &&
    parts[comp - 1] === "src" &&
    (relPosix.endsWith(".ts") || relPosix.endsWith(".tsx")) &&
    !relPosix.endsWith(".d.ts")
  ) {
    return DI_LIMITS.composition;
  }
  if (opts.compositionExists && relPosix === "apps/hub/src/main.ts") {
    return DI_LIMITS.main;
  }
  return null;
}

/**
 * @param {string} relPosix
 * @param {{ compositionExists?: boolean }} [opts]
 */
export function limitForPath(relPosix, opts = {}) {
  const hard = diHardLimitForPath(relPosix, opts);
  if (hard != null) return hard;
  if (relPosix.endsWith(".tsx")) return LIMITS[".tsx"];
  if (relPosix.endsWith(".ts")) return LIMITS[".ts"];
  return null;
}

/**
 * @param {string} root
 * @param {string[]} [scanRoots]
 * @returns {string[]} absolute paths
 */
export function listSourceFiles(root, scanRoots = SCAN_ROOTS) {
  /** @type {string[]} */
  const out = [];
  function walk(dir) {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      let st;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (SKIP_DIR_NAMES.has(name)) continue;
        if (name === "fixtures") continue;
        walk(p);
        continue;
      }
      if (!st.isFile()) continue;
      if (name.endsWith(".d.ts")) continue;
      if (!name.endsWith(".ts") && !name.endsWith(".tsx")) continue;
      const rel = relative(root, p).split(sep).join("/");
      if (isI18nTextPath(rel)) continue;
      out.push(p);
    }
  }
  for (const r of scanRoots) walk(join(root, r));
  return out.sort((a, b) => a.localeCompare(b));
}

/**
 * @param {unknown} raw
 * @returns {Map<string, number>}
 */
export function parseExceptions(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  /** @type {Map<string, number>} */
  const map = new Map();
  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      if (!entry || typeof entry.path !== "string" || typeof entry.lines !== "number") {
        throw new Error("Ausnahme-Eintrag braucht { path: string, lines: number }");
      }
      map.set(entry.path.split(sep).join("/"), entry.lines);
    }
    return map;
  }
  if (parsed && typeof parsed === "object" && parsed.files && typeof parsed.files === "object") {
    for (const [path, lines] of Object.entries(parsed.files)) {
      if (typeof lines !== "number") {
        throw new Error(`Ausnahme für ${path} braucht eine Zeilenzahl`);
      }
      map.set(String(path).split(sep).join("/"), lines);
    }
    return map;
  }
  throw new Error("Ausnahmeliste muss ein Array oder { files: { path: lines } } sein");
}

/**
 * @param {Map<string, number>} map
 */
export function serializeExceptions(map) {
  const files = [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, lines]) => ({ path, lines }));
  return `${JSON.stringify(files, null, 2)}\n`;
}

/**
 * @param {string} root
 * @param {string[]} [scanRoots]
 * @param {{ compositionExists?: boolean }} [opts]
 * @returns {{ path: string, lines: number, limit: number, diHard?: boolean }[]}
 */
export function measureOverLimit(root, scanRoots = SCAN_ROOTS, opts = {}) {
  const compositionExists =
    opts.compositionExists ?? existsSync(join(root, "apps", "hub", "src", "composition"));
  /** @type {{ path: string, lines: number, limit: number, diHard?: boolean }[]} */
  const over = [];
  for (const abs of listSourceFiles(root, scanRoots)) {
    const rel = relative(root, abs).split(sep).join("/");
    const hard = diHardLimitForPath(rel, { compositionExists });
    const limit = hard ?? limitForPath(rel, { compositionExists });
    if (limit == null) continue;
    const lines = countLines(readFileSync(abs, "utf8"));
    if (lines > limit) {
      over.push({ path: rel, lines, limit, ...(hard != null ? { diHard: true } : {}) });
    }
  }
  over.sort((a, b) => a.path.localeCompare(b.path));
  return over;
}

/**
 * @param {{
 *   over: { path: string, lines: number, limit: number, diHard?: boolean }[],
 *   exceptions: Map<string, number>,
 *   refExceptions: Map<string, number> | null,
 *   ref?: string,
 *   actualLines?: Map<string, number>,
 *   limits?: Map<string, number | null>,
 * }} args
 */
export function compareMaxLines({
  over,
  exceptions,
  refExceptions,
  ref = DEFAULT_REF,
  actualLines,
  limits,
}) {
  /** @type {string[]} */
  const problems = [];

  for (const item of over) {
    if (item.diHard) {
      problems.push(
        `${item.path}: ${item.lines} > D7-Limit ${item.limit} (ohne Ausnahmeliste)`,
      );
      continue;
    }
    const allowed = exceptions.get(item.path);
    if (allowed == null) {
      problems.push(`${item.path}: ${item.lines} > ${item.limit} (neu, nicht in Ausnahmeliste)`);
      continue;
    }
    if (item.lines > allowed) {
      problems.push(`${item.path}: ${item.lines} > eingefroren ${allowed}`);
    }
  }

  // T112.2: jeder Ausnahmewert muss dem Ist-Wert gleichen; weg oder unter Limit = rot.
  if (actualLines) {
    for (const [path, listed] of exceptions) {
      if (!actualLines.has(path)) {
        problems.push(`${path}: Ausnahme veraltet (Datei fehlt, gelistet ${listed})`);
        continue;
      }
      const actual = actualLines.get(path);
      if (actual !== listed) {
        problems.push(`${path}: Ausnahme ${listed} ≠ Ist ${actual}`);
      }
      const limit = limits?.get(path);
      if (typeof limit === "number" && actual <= limit) {
        problems.push(`${path}: Ausnahme veraltet (Ist ${actual} ≤ Limit ${limit})`);
      }
    }
  }

  if (refExceptions == null) {
    return {
      ok: problems.length === 0,
      currentCount: exceptions.size,
      baseCount: null,
      ref,
      detail:
        problems.length === 0
          ? `kein Ausnahme-Stand auf ${ref} — Erst-Einführung OK (${exceptions.size} Einträge, ${over.length} über Limit)`
          : problems.join("; "),
      problems,
    };
  }

  if (exceptions.size > refExceptions.size) {
    problems.push(
      `Ausnahmeliste wuchs: ${exceptions.size} > ${refExceptions.size} auf ${ref}`,
    );
  }
  for (const [path, listed] of exceptions) {
    if (!refExceptions.has(path)) {
      problems.push(`${path}: neuer Ausnahme-Eintrag (nicht auf ${ref})`);
      continue;
    }
    const baseListed = refExceptions.get(path);
    if (listed > baseListed) {
      problems.push(`${path}: Ausnahme stieg ${baseListed} → ${listed}`);
    }
  }

  const detail =
    problems.length === 0
      ? exceptions.size < refExceptions.size
        ? `Ausnahmeliste geschrumpft: ${exceptions.size} < ${refExceptions.size} auf ${ref}`
        : `Ausnahmeliste unverändert: ${exceptions.size} (== ${ref}); ${over.length} Dateien über Limit (eingefroren)`
      : problems.join("; ");

  return {
    ok: problems.length === 0,
    currentCount: exceptions.size,
    baseCount: refExceptions.size,
    ref,
    detail,
    problems,
  };
}

/** @param {string} path */
export function readExceptionsFile(path) {
  // T112.110: die Ausnahmeliste ist gelöscht — keine Datei heißt keine Ausnahmen (`check:arch-ratchet` verbietet sie).
  if (!existsSync(path)) return new Map();
  return parseExceptions(readFileSync(path, "utf8"));
}

/**
 * @param {string} ref
 * @param {{ root?: string, rel?: string, execFile?: typeof execFileSync }} [opts]
 * @returns {Map<string, number> | null}
 */
export function readExceptionsAtRef(ref, { root = REPO, rel = EXCEPTIONS_REL, execFile = execFileSync } = {}) {
  try {
    const raw = execFile("git", ["show", `${ref}:${rel}`], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return parseExceptions(raw);
  } catch (err) {
    const msg = String(err?.stderr ?? err?.message ?? err);
    if (/does not exist|exists on disk, but not in|Path .* does not exist|fatal: path/i.test(msg) || err?.status === 128) {
      return null;
    }
    throw err;
  }
}

/**
 * @param {{ root?: string, rel?: string, ref?: string, execFile?: typeof execFileSync, scanRoots?: string[] }} [opts]
 */
export function checkMaxLines({
  root = REPO,
  rel = EXCEPTIONS_REL,
  ref = DEFAULT_REF,
  execFile = execFileSync,
  scanRoots = SCAN_ROOTS,
} = {}) {
  const exceptions = readExceptionsFile(join(root, rel));
  const over = measureOverLimit(root, scanRoots);
  const refExceptions = readExceptionsAtRef(ref, { root, rel, execFile });
  const compositionExists = existsSync(join(root, "apps", "hub", "src", "composition"));
  /** @type {Map<string, number>} */
  const actualLines = new Map();
  /** @type {Map<string, number | null>} */
  const limits = new Map();
  for (const path of exceptions.keys()) {
    const abs = join(root, ...path.split("/"));
    if (!existsSync(abs)) continue;
    const text = readFileSync(abs, "utf8");
    actualLines.set(path, countLines(text));
    const hard = diHardLimitForPath(path, { compositionExists });
    limits.set(path, hard ?? limitForPath(path, { compositionExists }));
  }
  return {
    ...compareMaxLines({ over, exceptions, refExceptions, ref, actualLines, limits }),
    over,
  };
}

/**
 * Schreibt die aktuelle Über-Limit-Menge als Ausnahmeliste.
 * @param {{ root?: string, rel?: string, scanRoots?: string[] }} [opts]
 */
export function writeExceptions({ root = REPO, rel = EXCEPTIONS_REL, scanRoots = SCAN_ROOTS } = {}) {
  // D7-Hartlimits (composition/main) gehören nicht auf die Ausnahmeliste.
  const over = measureOverLimit(root, scanRoots).filter((o) => !o.diHard);
  const map = new Map(over.map((o) => [o.path, o.lines]));
  const text = serializeExceptions(map);
  writeFileSync(join(root, rel), text);
  return { count: map.size, over };
}

function parseArgs(argv) {
  let ref = DEFAULT_REF;
  let json = false;
  let write = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--ref" && argv[i + 1]) {
      ref = argv[++i];
    } else if (argv[i] === "--json") {
      json = true;
    } else if (argv[i] === "--write-exceptions") {
      write = true;
    }
  }
  return { ref, json, write };
}

function main() {
  const { ref, json, write } = parseArgs(process.argv.slice(2));
  if (write) {
    const { count, over } = writeExceptions();
    const maxLines = over.reduce((m, o) => Math.max(m, o.lines), 0);
    console.log(
      `check:max-lines: Ausnahmeliste geschrieben (${count} Dateien, max ${maxLines} Z.)`,
    );
    process.exit(0);
  }
  const result = checkMaxLines({ ref });
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`check:max-lines: ${result.ok ? "OK" : "ROT"} — ${result.detail}`);
    if (!result.ok) {
      for (const p of result.problems.slice(0, 20)) console.error(`  ${p}`);
      if (result.problems.length > 20) {
        console.error(`  … und ${result.problems.length - 20} weitere`);
      }
    }
  }
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
