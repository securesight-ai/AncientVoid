#!/usr/bin/env node
/**
 * EPIC-P112 T112.1 — `check:architektur` (Epic §3.2).
 *
 * Misst N1–N19 gegen die Zielwerte und sperrt Rückschritte gegenüber
 * `origin/main` (oder `--ref`). Ohne Parser; Importe über scanImports/
 * maskSource aus check-core-migration; LIMITS aus check-max-lines (Import-
 * Nachweis, Zählung der Ausnahmen bleibt dateibasiert).
 *
 * N19 (T112.118, AC-P112-9) misst wie N6, nur in der Schicht darüber: Hub-
 * `presentation/` mit Wertimport, `require` oder `import()` aus der I/O-Liste;
 * PWA-`presentation/` mit Browser-I/O-Bezeichner außerhalb von Kommentar und
 * Zeichenkette. Globales `fetch(` im Hub zählt in N6, in N19 nicht (Epic
 * T112.118 nennt nur den Wertimport).
 *
 * Aufruf: npm run check:architektur -- [modus] [--root ORDNER] [--ref REV]
 *   (ohne)              keine Messgröße schlechter als auf dem Ref; Listen ohne neue Einträge
 *   --status            immer grün; Tabelle Ist/Ziel + Einträge
 *   --metric <Nk> [--scope hub/<f>|pwa/<f>]   Zielwert für Nk (optional Feature)
 *   --note-1            alle Messgrößen am Ziel
 *   --json              JSON-Ausgabe
 *
 * Exit 0 grün, 1 rot, 2 Aufruf fehlerhaft.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { maskSource, routeDepsFields, scanImports, treeOf } from "./check-core-migration.mjs";
import { LIMITS } from "./check-max-lines.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = "check:architektur";
const DEFAULT_REF = "origin/main";
const ROUTE_CONTEXT = "apps/hub/src/route-context.ts";
const LEGACY = "apps/hub/src/composition/legacy.ts";
const CORE_PACKAGE = "@ancientvoid/core";
const CORE_DIR = "packages/core";
const HUB_SRC = "apps/hub/src";
const PWA_SRC = "apps/pwa/src";
const HUB_FEATURES = `${HUB_SRC}/features`;
const PWA_FEATURES = `${PWA_SRC}/features`;
const HUB_COMPOSITION = `${HUB_SRC}/composition`;
const MAX_LINES = ".max-lines-exceptions.json";
const KNOWN = ".dependency-cruiser-known-violations.json";
const SUPPRESSIONS = "eslint-suppressions.json";
const ALLOWLIST = ".shared-allowlist.json";
const CYCLES = ".feature-cycles-baseline.json";

const HUB_TOP_OK = new Set(["main.ts", "index.ts", "composition", "features", "shared"]);
const PWA_TOP_OK = new Set(["app", "features", "shared"]);
const LAYERS = new Set(["domain", "application", "infrastructure", "presentation"]);
const SOURCE_EXT = /\.[cm]?[jt]sx?$/;
const D_TS = /\.d\.ts$/;
const TEST_FILE = /\.test\.(?:ts|tsx|mts|mjs)$/;
const TEST_RE = /(?<![.\w$])(?:it|test)(?:\.(?:each\([^)]*\)|concurrent))?\s*\(/g;
const EXPECT_RE = /(?<![.\w$])expect\s*\(/g;

/** M1: path/url erlaubt; crypto zählt; util nur als import type. */
const HUB_IO_MODS = new Set([
  "fs",
  "fs/promises",
  "child_process",
  "net",
  "http",
  "https",
  "http2",
  "dgram",
  "dns",
  "dns/promises",
  "os",
  "sqlite",
  "tls",
  "readline",
  "worker_threads",
  "cluster",
  "crypto",
  "util",
  "node:fs",
  "node:fs/promises",
  "node:child_process",
  "node:net",
  "node:http",
  "node:https",
  "node:http2",
  "node:dgram",
  "node:dns",
  "node:dns/promises",
  "node:os",
  "node:sqlite",
  "node:tls",
  "node:readline",
  "node:worker_threads",
  "node:cluster",
  "node:crypto",
  "node:util",
]);
const PWA_IO_IDENTS = ["fetch", "WebSocket", "EventSource", "localStorage", "sessionStorage", "indexedDB"];
const HUB_PRESENTATION_RE = new RegExp(`^${HUB_FEATURES}/([^/]+)/presentation/`);
const PWA_PRESENTATION_RE = new RegExp(`^${PWA_FEATURES}/([^/]+)/presentation/`);
const I18N_KEEP = new Set([
  "index.ts",
  "format.ts",
  "day-label.ts",
  "de.ts",
  "en.ts",
  "de/common.ts",
  "en/common.ts",
]);
/** N14-Scope: Schlüsselpräfix → pwa/<feature> (M1: app/common/skillrec/tts). */
export const I18N_PREFIX_TO_FEATURE = Object.freeze({
  newsession: "new-session",
  windows: "app",
  quick: "app",
  app: "app",
  common: "common",
  skillrec: "skill-recommendations",
  tts: "voice",
  dock: "app",
});

const TARGETS = Object.freeze({
  N1: 0,
  N2: 0,
  N3: 0,
  N4: 0,
  N5: 0,
  N6: 0,
  N7: 0,
  N8: 0,
  N9: 0,
  N10: 0,
  N11: 0,
  N12: 0,
  N13: 0,
  N14: 0,
  N15: 0,
  N16: 0,
  N17: { maxScc: 0, noCircular: 0 },
  N18: "floor",
  N19: 0,
});

const LIST_IDS = new Set(["N6", "N7", "N8", "N9", "N10", "N11", "N15", "N16", "N19"]);
const USAGE =
  "Aufruf: npm run check:architektur -- [--status | --metric Nk [--scope hub/f|pwa/f] | --note-1 | --json] [--ref REV] [--root ORDNER]";

void LIMITS; // Nachweis: LIMITS aus check-max-lines (Epic §3.2)

/* ------------------------------------------------------------------ Tree */

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const makeTree = (paths, text) => {
  const set = new Set(paths);
  return { paths: [...paths].sort(byText), has: (p) => set.has(p), text };
};

function gitText(root, args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args[0]} in ${root}: ${(r.stderr || r.stdout || "").trim() || "fehlgeschlagen"}`);
  return r.stdout;
}

const ARCH_PREFIXES = [
  "apps/hub/src/",
  "apps/pwa/src/",
  "apps/hub/test/",
  "apps/pwa/test/",
  "packages/",
  MAX_LINES,
  KNOWN,
  SUPPRESSIONS,
  ALLOWLIST,
  CYCLES,
];

/** Arbeitsbaum: git-tracked + untracked, nicht ignoriert. */
export function readWorkTree(root = REPO) {
  const paths = gitText(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
    .split("\0")
    .filter((p) => p !== "" && statSync(join(root, p), { throwIfNoEntry: false })?.isFile());
  const cache = new Map();
  return makeTree(paths, (p) => {
    if (!cache.has(p)) cache.set(p, readFileSync(join(root, p), "utf8"));
    return cache.get(p);
  });
}

/** Stand einer Revision; nur Pfade, die die Messung braucht. */
export function readRevision(root, sha) {
  const paths = gitText(root, ["ls-tree", "-r", "--name-only", "-z", sha])
    .split("\0")
    .filter((p) => ARCH_PREFIXES.some((prefix) => p === prefix || p.startsWith(prefix)));
  if (paths.length === 0) return makeTree([], () => "");
  const r = spawnSync("git", ["cat-file", "--batch"], {
    cwd: root,
    input: `${paths.map((p) => `${sha}:${p}`).join("\n")}\n`,
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`git cat-file in ${root}: ${r.stderr.toString("utf8").trim()}`);
  const texts = new Map();
  let pos = 0;
  for (const p of paths) {
    const lineEnd = r.stdout.indexOf(10, pos);
    const size = /^[0-9a-f]+ blob (\d+)$/.exec(r.stdout.subarray(pos, lineEnd).toString("utf8"))?.[1];
    if (size === undefined) throw new Error(`${sha}:${p} ist kein Blob`);
    const start = lineEnd + 1;
    texts.set(p, r.stdout.subarray(start, start + Number(size)).toString("utf8"));
    pos = start + Number(size) + 1;
  }
  return makeTree(paths, (p) => texts.get(p) ?? "");
}

export { treeOf };

const countLines = (text) => text.split("\n").length;
const isSource = (p) => SOURCE_EXT.test(p) && !D_TS.test(p) && !TEST_FILE.test(p);

/* ------------------------------------------------------------------ Hilfen */

function isTypeOnlyImport(source, imp) {
  const head = source.slice(imp.start, Math.min(imp.end, imp.start + 24));
  return /^(?:import|export)\s+type\b/.test(head);
}

function createFeatureName(feature) {
  const pascal = feature
    .split(/[-_]/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("");
  return `create${pascal}Feature`;
}

function featureDirs(tree, featuresRoot) {
  const names = new Set();
  const prefix = `${featuresRoot}/`;
  for (const p of tree.paths) {
    if (!p.startsWith(prefix)) continue;
    const rest = p.slice(prefix.length);
    const name = rest.split("/")[0];
    if (name) names.add(name);
  }
  return [...names].sort(byText);
}

function topEntries(tree, srcRoot) {
  const prefix = `${srcRoot}/`;
  const found = new Set();
  for (const p of tree.paths) {
    if (!p.startsWith(prefix)) continue;
    const rest = p.slice(prefix.length);
    const top = rest.split("/")[0];
    if (top) found.add(top);
  }
  // leere Ordner erscheinen nicht in git — nur Dateien/Unterpfade
  return [...found].sort(byText);
}

/** T112.5 — Spec zeigt auf platform/, modules/ oder route-context. */
export function isLegacyStructureSpec(spec) {
  const s = String(spec).replace(/\\/g, "/");
  if (s.includes("/platform/") || /(?:^|\/)platform(?:\.ts)?$/.test(s)) return true;
  if (s.includes("/modules/") || /(?:^|\/)modules(?:\.ts)?$/.test(s)) return true;
  return (
    s === "route-context" ||
    s.endsWith("/route-context") ||
    s.endsWith("/route-context.ts") ||
    s.endsWith("route-context.ts")
  );
}

/**
 * Dateien unter apps/{hub,pwa}/src (außer platform/modules selbst), die
 * Legacy-Pfade importieren — Ratchet „zielstruktur“ (T112.5).
 */
export function legacyStructureImporters(tree) {
  const entries = [];
  for (const p of tree.paths) {
    if (!SOURCE_EXT.test(p) || D_TS.test(p)) continue;
    if (!p.startsWith(`${HUB_SRC}/`) && !p.startsWith(`${PWA_SRC}/`)) continue;
    if (p.includes("/platform/") || p.includes("/modules/")) continue;
    try {
      if (scanImports(tree.text(p)).some((i) => isLegacyStructureSpec(i.spec))) entries.push(p);
    } catch {
      /* skip */
    }
  }
  return entries.sort(byText);
}

const PWA_APP = `${PWA_SRC}/app`;
const DENSE_IMPORT_RE = /^import\s+(?:type\s+)?\{([^}]+)\}/;

/**
 * T112.7 — Konfliktschutz: in `apps/pwa/src/app/*.tsx` keine Importzeile
 * mit mehr als drei Namen in `{…}`.
 * @returns {{ path: string, line: number, count: number }[]}
 */
export function densePwaAppImportLines(tree) {
  /** @type {{ path: string, line: number, count: number }[]} */
  const hits = [];
  for (const p of tree.paths) {
    if (!p.startsWith(`${PWA_APP}/`) || !p.endsWith(".tsx")) continue;
    // nur direkt unter app/, keine Unterordner
    const rest = p.slice(PWA_APP.length + 1);
    if (rest.includes("/")) continue;
    let text;
    try {
      text = tree.text(p);
    } catch {
      continue;
    }
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      const m = DENSE_IMPORT_RE.exec(lines[i]);
      if (!m) continue;
      const count = m[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean).length;
      if (count > 3) hits.push({ path: p, line: i + 1, count });
    }
  }
  return hits;
}

function parseJson(tree, path, fallback) {
  if (!tree.has(path)) return fallback;
  try {
    return JSON.parse(tree.text(path));
  } catch {
    return fallback;
  }
}

function returnObjectKeys(source, fnName) {
  const masked = maskSource(source);
  const fn = new RegExp(`\\b(?:export\\s+)?(?:async\\s+)?function\\s+${fnName}\\b`).exec(masked)
    ?? new RegExp(`\\b${fnName}\\s*=\\s*(?:async\\s*)?(?:\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*=>`).exec(masked);
  if (!fn) return [];
  const from = fn.index;
  const ret = /\breturn\s*\{/.exec(masked.slice(from));
  if (!ret) return [];
  const start = from + ret.index + ret[0].length;
  const keys = [];
  let depth = 0;
  let atStart = true;
  for (let i = start; i < masked.length; i += 1) {
    const c = masked[i];
    if (c === "{" || c === "(" || c === "[") depth += 1;
    else if (c === "}" || c === ")" || c === "]") {
      if (depth === 0 && c === "}") break;
      depth -= 1;
    } else if (depth === 0 && (c === "\n" || c === "," || c === ";")) atStart = true;
    else if (depth === 0 && atStart && /[A-Za-z_$]/.test(c)) {
      const m = /^([A-Za-z_$][\w$]*)\s*:/.exec(masked.slice(i, i + 120));
      const short = /^([A-Za-z_$][\w$]*)\s*[,}]/.exec(masked.slice(i, i + 120));
      if (m) keys.push(m[1]);
      else if (short) keys.push(short[1]);
      atStart = false;
    } else if (!/\s/.test(c)) atStart = false;
  }
  return keys;
}

function hasFetchCall(masked) {
  return /(?<![\w$.])fetch\s*\(/.test(masked);
}

/**
 * `require("<modul>")` aus der I/O-Liste. Die maskierte Quelle verrät die Stelle
 * des Aufrufs (kein Kommentar, keine Zeichenkette); das Modul steht nur im
 * Original, weil maskSource den Inhalt von Zeichenketten auf Leerzeichen setzt.
 */
function hasRequireIo(source, masked) {
  for (const m of masked.matchAll(/(?<![\w$.])require\s*\(\s*/g)) {
    const literal = /^(['"])([^'"]*)\1/.exec(source.slice(m.index + m[0].length));
    if (literal && HUB_IO_MODS.has(literal[2])) return true;
  }
  return false;
}

/** Wertimport (nicht `import type`), `require` oder `import()` aus der I/O-Liste — N6 und N19 teilen sich die Erkennung. */
function hubIoImport(source, masked = maskSource(source)) {
  for (const imp of scanImports(source)) {
    if (isTypeOnlyImport(source, imp)) continue;
    if (HUB_IO_MODS.has(imp.spec)) return true;
  }
  return hasRequireIo(source, masked);
}

function hubApplicationHasIo(source) {
  const masked = maskSource(source);
  return hubIoImport(source, masked) || hasFetchCall(masked);
}

function pwaLayerHasIo(source) {
  const masked = maskSource(source);
  for (const id of PWA_IO_IDENTS) {
    const re = new RegExp(`(?<![.\\w$])${id}(?![\\w$])`);
    if (re.test(masked)) return true;
  }
  return false;
}

function classExtends(source) {
  const masked = maskSource(source);
  /** @type {{ name: string, base: string }[]} */
  const hits = [];
  for (const m of masked.matchAll(/\bclass(?:\s+([A-Za-z_$][\w$]*))?\s+extends\s+([A-Za-z_$][\w$]*)/g)) {
    hits.push({ name: m[1] ?? "(anonymous)", base: m[2] });
  }
  return hits.filter((h) => !h.base.endsWith("Error"));
}

function scopeMatch(path, scope) {
  if (!scope) return true;
  const m = /^(hub|pwa)\/([^/]+)$/.exec(scope);
  if (!m) return false;
  const root = m[1] === "hub" ? HUB_FEATURES : PWA_FEATURES;
  return path.startsWith(`${root}/${m[2]}/`) || path === `${root}/${m[2]}`;
}

function filterEntries(entries, scope) {
  if (!scope) return entries;
  return entries.filter((e) => {
    const path = typeof e === "string" ? e : e.path;
    return scopeMatch(path, scope);
  });
}

function countTestsIn(tree, prefixes) {
  let testFiles = 0;
  let tests = 0;
  let expects = 0;
  for (const p of tree.paths) {
    if (!prefixes.some((pre) => p.startsWith(pre))) continue;
    if (!TEST_FILE.test(p) && !/\.test\./.test(p)) continue;
    if (!SOURCE_EXT.test(p) && !p.endsWith(".mjs")) continue;
    testFiles += 1;
    const text = tree.text(p);
    tests += (text.match(TEST_RE) ?? []).length;
    expects += (text.match(EXPECT_RE) ?? []).length;
  }
  return { testFiles, tests, expects };
}

function featureMaxScc(tree, featuresRoot) {
  const features = featureDirs(tree, featuresRoot);
  if (features.length === 0) return 0;
  const index = new Map(features.map((f, i) => [f, i]));
  /** @type {Map<string, Set<string>>} */
  const graph = new Map(features.map((f) => [f, new Set()]));
  const prefix = `${featuresRoot}/`;
  for (const p of tree.paths) {
    if (!p.startsWith(prefix) || !isSource(p)) continue;
    const fromFeat = p.slice(prefix.length).split("/")[0];
    if (!index.has(fromFeat)) continue;
    let text;
    try {
      text = tree.text(p);
    } catch {
      continue;
    }
    for (const imp of scanImports(text)) {
      if (!imp.spec.startsWith(".")) continue;
      // relative → resolve against file dir toward featuresRoot
      const parts = p.split("/");
      parts.pop();
      for (const seg of imp.spec.split("/")) {
        if (seg === "." || seg === "") continue;
        if (seg === "..") parts.pop();
        else parts.push(seg);
      }
      const resolved = parts.join("/");
      if (!resolved.startsWith(prefix)) continue;
      const toFeat = resolved.slice(prefix.length).split("/")[0];
      if (toFeat && toFeat !== fromFeat && index.has(toFeat)) graph.get(fromFeat).add(toFeat);
    }
  }
  // Tarjan
  let idx = 0;
  const stack = [];
  const onStack = new Set();
  const indices = new Map();
  const low = new Map();
  let max = 0;
  function strong(v) {
    indices.set(v, idx);
    low.set(v, idx);
    idx += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!indices.has(w)) {
        strong(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v), indices.get(w)));
    }
    if (low.get(v) === indices.get(v)) {
      const scc = [];
      for (;;) {
        const w = stack.pop();
        onStack.delete(w);
        scc.push(w);
        if (w === v) break;
      }
      if (scc.length > 1) max = Math.max(max, scc.length);
    }
  }
  for (const v of graph.keys()) if (!indices.has(v)) strong(v);
  return max;
}

/* ------------------------------------------------------------------ Messung */

/**
 * @typedef {{ id: string, value: unknown, entries: unknown[], hub?: number, pwa?: number, pending?: boolean, detail?: string }} Metric
 */

export function measure(tree, { n10 } = {}) {
  /** @type {Record<string, Metric>} */
  const metrics = {};

  // N1
  {
    const entries = [];
    for (const p of tree.paths) {
      if (!isSource(p) && !TEST_FILE.test(p)) continue;
      if (!SOURCE_EXT.test(p)) continue;
      try {
        const src = tree.text(p);
        if (scanImports(src).some((i) => i.spec === CORE_PACKAGE || i.spec.startsWith(`${CORE_PACKAGE}/`))) {
          entries.push(p);
        }
      } catch {
        /* skip */
      }
    }
    const coreExists = tree.paths.some((p) => p === CORE_DIR || p.startsWith(`${CORE_DIR}/`));
    if (coreExists) entries.push(`${CORE_DIR}/ (exists)`);
    metrics.N1 = { id: "N1", value: entries.length, entries };
  }

  // N2
  {
    if (!tree.has(ROUTE_CONTEXT)) metrics.N2 = { id: "N2", value: 0, entries: [] };
    else {
      const fields = routeDepsFields(tree.text(ROUTE_CONTEXT));
      metrics.N2 = { id: "N2", value: fields.length, entries: fields };
    }
  }

  // N3
  {
    if (!tree.has(ROUTE_CONTEXT)) metrics.N3 = { id: "N3", value: 0, entries: [] };
    else {
      const keys = returnObjectKeys(tree.text(ROUTE_CONTEXT), "createRouteContext");
      metrics.N3 = { id: "N3", value: keys.length, entries: keys };
    }
  }

  // N4
  {
    if (!tree.has(LEGACY)) metrics.N4 = { id: "N4", value: 0, entries: [] };
    else {
      const lines = countLines(tree.text(LEGACY));
      metrics.N4 = { id: "N4", value: lines, entries: [{ path: LEGACY, lines }] };
    }
  }

  // N5
  {
    const entries = [];
    for (const p of tree.paths) {
      if (!SOURCE_EXT.test(p) || D_TS.test(p)) continue;
      try {
        const src = tree.text(p);
        if (
          scanImports(src).some((i) => {
            const s = i.spec.replace(/\\/g, "/");
            return s === "route-context" || s.endsWith("/route-context") || s.endsWith("/route-context.ts") || s.endsWith("route-context.ts");
          })
        ) {
          entries.push(p);
        }
      } catch {
        /* skip */
      }
    }
    metrics.N5 = { id: "N5", value: entries.length, entries };
  }

  // N6
  {
    const hub = [];
    const pwa = [];
    for (const p of tree.paths) {
      if (!isSource(p)) continue;
      const hubApp = p.match(new RegExp(`^${HUB_FEATURES}/([^/]+)/application/`));
      if (hubApp) {
        if (hubApplicationHasIo(tree.text(p))) hub.push(p);
        continue;
      }
      const pwaLayer = p.match(new RegExp(`^${PWA_FEATURES}/([^/]+)/(application|domain)/`));
      if (pwaLayer && pwaLayerHasIo(tree.text(p), p.endsWith(".tsx"))) pwa.push(p);
    }
    metrics.N6 = {
      id: "N6",
      value: hub.length + pwa.length,
      hub: hub.length,
      pwa: pwa.length,
      entries: [...hub, ...pwa],
    };
  }

  // N7
  {
    const entries = [];
    for (const p of tree.paths) {
      if (!isSource(p)) continue;
      if (!p.includes("/features/") || (!p.includes("/domain/") && !p.includes("/application/"))) continue;
      if (!p.startsWith("apps/hub/") && !p.startsWith("apps/pwa/")) continue;
      for (const hit of classExtends(tree.text(p))) {
        entries.push({ path: p, name: hit.name, base: hit.base });
      }
    }
    metrics.N7 = { id: "N7", value: entries.length, entries };
  }

  // N8 (+ zielstruktur-Importe für Ratchet T112.5)
  {
    const hubBad = topEntries(tree, HUB_SRC).filter((e) => !HUB_TOP_OK.has(e)).map((e) => `${HUB_SRC}/${e}`);
    const pwaBad = topEntries(tree, PWA_SRC).filter((e) => !PWA_TOP_OK.has(e)).map((e) => `${PWA_SRC}/${e}`);
    const entries = [...hubBad, ...pwaBad];
    metrics.N8 = {
      id: "N8",
      value: entries.length,
      hub: hubBad.length,
      pwa: pwaBad.length,
      entries,
      legacyImporters: legacyStructureImporters(tree),
    };
  }

  // N9
  {
    const entries = [];
    for (const name of featureDirs(tree, HUB_FEATURES)) {
      const indexPath = `${HUB_FEATURES}/${name}/index.ts`;
      const compPath = `${HUB_COMPOSITION}/${name}.ts`;
      const want = createFeatureName(name);
      let hasCreate = false;
      if (tree.has(indexPath)) {
        const src = tree.text(indexPath);
        hasCreate = new RegExp(`\\b(?:export\\s+(?:async\\s+)?function\\s+${want}\\b|export\\s+(?:const|function)\\s+${want}\\b|\\b${want}\\s*=)`).test(src)
          || src.includes(`function ${want}`)
          || new RegExp(`\\bexport\\s*\\{[^}]*\\b${want}\\b`).test(src);
        // auch: export function createXFeature
        if (!hasCreate) hasCreate = new RegExp(`\\b${want}\\b`).test(src) && /\bcreate[A-Z][A-Za-z0-9]*Feature\b/.test(src);
      }
      const hasComp = tree.has(compPath);
      if (!hasCreate || !hasComp) {
        entries.push({
          path: `${HUB_FEATURES}/${name}`,
          feature: name,
          missingCreate: !hasCreate,
          missingComposition: !hasComp,
        });
      }
    }
    metrics.N9 = { id: "N9", value: entries.length, entries };
  }

  // N10 — Stub bis T112.6
  {
    if (n10 && typeof n10.value === "number") {
      metrics.N10 = { id: "N10", value: n10.value, entries: n10.entries ?? [], pending: false };
    } else {
      metrics.N10 = {
        id: "N10",
        value: null,
        entries: [],
        pending: true,
        detail: "wartet auf check:di D4b (T112.6)",
      };
    }
  }

  // N11
  {
    const raw = parseJson(tree, MAX_LINES, []);
    const list = Array.isArray(raw) ? raw : [];
    const entries = list
      .filter((e) => {
        const path = typeof e === "string" ? e : e?.path;
        return typeof path === "string" && path.startsWith("apps/") && path.includes("/src/");
      })
      .map((e) => (typeof e === "string" ? e : e.path));
    const hub = entries.filter((p) => p.startsWith("apps/hub/")).length;
    const pwa = entries.filter((p) => p.startsWith("apps/pwa/")).length;
    metrics.N11 = { id: "N11", value: entries.length, hub, pwa, entries };
  }

  // N12
  {
    let lines = 0;
    const entries = [];
    for (const p of tree.paths) {
      if (!p.startsWith(`${PWA_FEATURES}/`) || !isSource(p)) continue;
      const rest = p.slice(`${PWA_FEATURES}/`.length);
      const [feat, ...parts] = rest.split("/");
      if (!feat || parts.length === 0) continue;
      const file = parts.join("/");
      if (file === "index.ts" || file === "i18n.ts") continue;
      if (LAYERS.has(parts[0])) continue;
      const n = countLines(tree.text(p));
      lines += n;
      entries.push({ path: p, lines: n });
    }
    metrics.N12 = { id: "N12", value: lines, entries };
  }

  // N13
  {
    const allow = parseJson(tree, ALLOWLIST, { entries: [] });
    const allowed = new Set(
      (Array.isArray(allow) ? allow : allow.entries ?? [])
        .map((e) => (typeof e === "string" ? e : e.path))
        .map((p) => String(p).replace(/^shared\//, "").replace(/\/$/, "")),
    );
    let lines = 0;
    const entries = [];
    const sharedRoot = `${PWA_SRC}/shared/`;
    for (const p of tree.paths) {
      if (!p.startsWith(sharedRoot) || !isSource(p)) continue;
      const rest = p.slice(sharedRoot.length);
      const top = rest.split("/")[0]?.replace(/\.tsx?$/, "") ?? "";
      // Ordner oder Datei auf Top-Level: Allowlist-Pfad ist Ordnername
      const topDir = rest.includes("/") ? rest.split("/")[0] : top;
      if (allowed.has(topDir)) continue;
      const n = countLines(tree.text(p));
      lines += n;
      entries.push({ path: p, lines: n });
    }
    metrics.N13 = { id: "N13", value: lines, entries };
  }

  // N14
  {
    let lines = 0;
    const entries = [];
    const i18nRoot = `${PWA_SRC}/shared/i18n/`;
    for (const p of tree.paths) {
      if (!p.startsWith(i18nRoot) || !SOURCE_EXT.test(p) || D_TS.test(p)) continue;
      const rel = p.slice(i18nRoot.length);
      if (I18N_KEEP.has(rel)) continue;
      const n = countLines(tree.text(p));
      lines += n;
      entries.push({ path: p, lines: n });
    }
    metrics.N14 = { id: "N14", value: lines, entries };
  }

  // N15
  {
    const raw = parseJson(tree, KNOWN, []);
    const list = Array.isArray(raw) ? raw : raw.violations ?? [];
    const entries = list.map((v, i) => ({
      path: v.from ?? v.module ?? `#${i}`,
      rule: v.rule?.name ?? v.rule ?? "",
      to: v.to,
    }));
    const hub = entries.filter((e) => String(e.path).startsWith("apps/hub/")).length;
    const pwa = entries.filter((e) => String(e.path).startsWith("apps/pwa/")).length;
    metrics.N15 = { id: "N15", value: entries.length, hub, pwa, entries };
  }

  // N16
  {
    const raw = parseJson(tree, SUPPRESSIONS, {});
    const entries = [];
    for (const [path, rules] of Object.entries(raw ?? {})) {
      const count = Object.values(rules ?? {}).reduce((a, r) => a + (typeof r?.count === "number" ? r.count : 1), 0);
      entries.push({ path, count });
    }
    const value = entries.reduce((a, e) => a + e.count, 0);
    const hub = entries.filter((e) => e.path.startsWith("apps/hub/")).reduce((a, e) => a + e.count, 0);
    const pwa = entries.filter((e) => e.path.startsWith("apps/pwa/")).reduce((a, e) => a + e.count, 0);
    metrics.N16 = { id: "N16", value, hub, pwa, entries };
  }

  // N17
  {
    const maxScc = Math.max(featureMaxScc(tree, HUB_FEATURES), featureMaxScc(tree, PWA_FEATURES));
    const known = metrics.N15.entries ?? [];
    const noCircular = known.filter((e) => e.rule === "no-circular").length;
    metrics.N17 = {
      id: "N17",
      value: { maxScc, noCircular },
      entries: known.filter((e) => e.rule === "no-circular"),
    };
  }

  // N18
  {
    const counts = countTestsIn(tree, ["apps/", "packages/"]);
    metrics.N18 = {
      id: "N18",
      value: counts,
      entries: [],
    };
  }

  // N19 — presentation ohne I/O (T112.118): dieselbe Erkennung wie N6, Schicht presentation/.
  {
    const hub = [];
    const pwa = [];
    for (const p of tree.paths) {
      if (!isSource(p)) continue;
      if (HUB_PRESENTATION_RE.test(p)) {
        if (hubIoImport(tree.text(p))) hub.push(p);
      } else if (PWA_PRESENTATION_RE.test(p)) {
        if (pwaLayerHasIo(tree.text(p), p.endsWith(".tsx"))) pwa.push(p);
      }
    }
    metrics.N19 = {
      id: "N19",
      value: hub.length + pwa.length,
      hub: hub.length,
      pwa: pwa.length,
      entries: [...hub, ...pwa],
    };
  }

  return metrics;
}

/* ------------------------------------------------------------------ Vergleich */

function entryKey(e) {
  if (typeof e === "string") return e;
  if (e && typeof e === "object") {
    if (e.path && e.base) return `${e.path}::${e.name}->${e.base}`;
    if (e.path && e.feature) return e.path;
    // N15: from/to/rule — gleiche Form wie check-arch-ratchet (T112.2/T112.3).
    if (e.path && (e.rule != null || e.to != null)) return `${e.path}\0${e.to ?? ""}\0${e.rule ?? ""}`;
    // N10 / D4b
    if (e.file && e.field) return `${e.file}::${e.field}`;
    if (e.path) return e.path;
    return JSON.stringify(e);
  }
  return String(e);
}

function ruleFromEntryKey(key) {
  const parts = String(key).split("\0");
  return parts.length >= 3 ? parts[2] : "";
}

function numericValue(m) {
  if (m == null || m.pending) return null;
  if (typeof m.value === "number") return m.value;
  if (m.id === "N17") return (m.value?.maxScc ?? 0) + (m.value?.noCircular ?? 0) * 1000;
  if (m.id === "N18") return m.value?.tests ?? 0;
  return null;
}

export function atTarget(metric, id = metric?.id) {
  if (!metric || metric.pending) return false;
  const ziel = TARGETS[id];
  if (id === "N17") {
    return metric.value?.maxScc === 0 && metric.value?.noCircular === 0;
  }
  if (id === "N18") {
    return (metric.value?.tests ?? 0) > 0 && (metric.value?.expects ?? 0) > 0;
  }
  if (id === "N10" && metric.pending) return false;
  return metric.value === ziel;
}

export function ratchetProblems(current, base) {
  /** @type {string[]} */
  const problems = [];
  for (const id of Object.keys(TARGETS)) {
    const cur = current[id];
    const bas = base[id];
    if (!cur) continue;
    if (cur.pending || bas?.pending) continue;

    if (LIST_IDS.has(id)) {
      const baseKeys = new Set((bas?.entries ?? []).map(entryKey));
      const baseRules = new Set([...baseKeys].map(ruleFromEntryKey).filter(Boolean));
      let added = (cur.entries ?? []).map(entryKey).filter((k) => !baseKeys.has(k));
      // N15: Erst-Baseline einer neuen Grenzregel (T112.3) darf wachsen.
      if (id === "N15") {
        added = added.filter((k) => baseRules.has(ruleFromEntryKey(k)));
      }
      // N16: neue Datei-Einträge ok (Startbaseline T112.4); count je Datei prüft entryKey=path.
      if (id === "N16") {
        const baseByPath = new Map((bas?.entries ?? []).map((e) => [e.path, e.count ?? 0]));
        for (const e of cur.entries ?? []) {
          const prev = baseByPath.get(e.path);
          if (prev != null && (e.count ?? 0) > prev) {
            problems.push(`N16: ${e.path} count ${prev} → ${e.count}`);
          }
        }
        if (typeof cur.value === "number" && typeof bas?.value === "number" && cur.value > bas.value) {
          /* Summe darf steigen, wenn nur neue Dateien — count-Wachstum oben geprüft */
        }
        continue;
      }
      if (added.length > 0) {
        problems.push(`${id}: ${added.length} neue Einträge (z. B. ${added.slice(0, 3).join(", ")})`);
      }
      // skalare Verschlechterung zusätzlich (N15: Wachstum nur durch neue Regeln ok)
      if (typeof cur.value === "number" && typeof bas?.value === "number" && cur.value > bas.value) {
        if (id === "N15" && added.length === 0) {
          /* nur neue Regeln → ok */
        } else {
          problems.push(`${id}: ${cur.value} > ${bas.value} auf Basis`);
        }
      }
      continue;
    }

    if (id === "N18") {
      const c = cur.value ?? {};
      const b = bas?.value ?? {};
      for (const k of ["testFiles", "tests", "expects"]) {
        if ((c[k] ?? 0) < (b[k] ?? 0)) problems.push(`${id}.${k}: ${c[k] ?? 0} < ${b[k] ?? 0} (darf nicht sinken)`);
      }
      continue;
    }

    if (id === "N17") {
      if ((cur.value?.maxScc ?? 0) > (bas?.value?.maxScc ?? 0)) {
        problems.push(`N17.maxScc: ${cur.value.maxScc} > ${bas.value.maxScc}`);
      }
      if ((cur.value?.noCircular ?? 0) > (bas?.value?.noCircular ?? 0)) {
        problems.push(`N17.noCircular: ${cur.value.noCircular} > ${bas.value.noCircular}`);
      }
      continue;
    }

    const cv = numericValue(cur);
    const bv = numericValue(bas);
    if (cv != null && bv != null && cv > bv) problems.push(`${id}: ${cv} > ${bv} auf Basis`);
  }

  // T112.5 zielstruktur: neue Importeure von platform/modules/route-context
  {
    const baseImp = new Set(base.N8?.legacyImporters ?? []);
    const added = (current.N8?.legacyImporters ?? []).filter((p) => !baseImp.has(p));
    for (const p of added.slice(0, 20)) {
      problems.push(`zielstruktur: neue Datei ${p} importiert platform/modules/route-context`);
    }
    if (added.length > 20) {
      problems.push(`zielstruktur: … +${added.length - 20} weitere neue Legacy-Importeure`);
    }
  }
  return problems;
}

export function note1Problems(metrics) {
  /** @type {string[]} */
  const problems = [];
  for (const id of Object.keys(TARGETS)) {
    const m = metrics[id];
    if (m?.pending) continue; // N10 bis T112.6
    if (!atTarget(m, id)) {
      problems.push(`${id}: Ist=${formatValue(m)} Ziel=${formatZiel(id)}`);
    }
  }
  return problems;
}

export function metricProblems(metrics, id, scope) {
  const m = metrics[id];
  if (!m) return [`unbekannte Messgröße ${id}`];
  if (m.pending) return [`${id} ausstehend: ${m.detail ?? "pending"}`];
  let entries = m.entries ?? [];
  if (scope) entries = filterEntries(entries, scope);
  if (scope && LIST_IDS.has(id)) {
    const scoped = { ...m, value: entries.length, entries };
    if (id === "N16") scoped.value = entries.reduce((a, e) => a + (e.count ?? 1), 0);
    if (id === "N12" || id === "N13" || id === "N14") {
      scoped.value = entries.reduce((a, e) => a + (e.lines ?? 0), 0);
    }
    // Hub-/PWA-Anteil der Listen mit Pfad-Einträgen (N6, N8, N11, N19) fürs Feature, nicht die ganze App.
    if ((scoped.hub != null || scoped.pwa != null) && entries.every((e) => typeof e === "string")) {
      scoped.hub = entries.filter((e) => e.startsWith("apps/hub/")).length;
      scoped.pwa = entries.filter((e) => e.startsWith("apps/pwa/")).length;
    }
    return atTarget({ ...scoped, id }, id) ? [] : [`${id}@${scope}: Ist=${formatValue(scoped)} Ziel=${formatZiel(id)}`];
  }
  if (scope && (id === "N12" || id === "N13" || id === "N14")) {
    const scopedEntries = filterEntries(entries, scope);
    const value = scopedEntries.reduce((a, e) => a + (e.lines ?? 0), 0);
    return value === 0 ? [] : [`${id}@${scope}: Ist=${value} Ziel=0`];
  }
  return atTarget(m, id) ? [] : [`${id}: Ist=${formatValue(m)} Ziel=${formatZiel(id)}`];
}

function formatValue(m) {
  if (!m) return "?";
  if (m.pending) return "pending";
  if (m.id === "N17") return `${m.value.maxScc}; ${m.value.noCircular}`;
  if (m.id === "N18") return `${m.value.testFiles} Dateien, ${m.value.tests} Tests, ${m.value.expects} expects`;
  if (m.hub != null || m.pwa != null) return `${m.value} (Hub ${m.hub ?? 0}, PWA ${m.pwa ?? 0})`;
  return String(m.value);
}

function formatZiel(id) {
  const z = TARGETS[id];
  if (id === "N17") return "0; 0";
  if (id === "N18") return "sinkt nie";
  return String(z);
}

/* ------------------------------------------------------------------ CLI */

export function parseArgs(argv) {
  /** @type {{ mode: string, metric?: string, scope?: string, ref: string, root: string, json: boolean }} */
  const out = { mode: "ratchet", ref: DEFAULT_REF, root: REPO, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--status") out.mode = "status";
    else if (a === "--note-1") out.mode = "note-1";
    else if (a === "--json") out.json = true;
    else if (a === "--metric" && argv[i + 1]) {
      out.mode = "metric";
      out.metric = argv[++i];
    } else if (a === "--scope" && argv[i + 1]) out.scope = argv[++i];
    else if (a === "--ref" && argv[i + 1]) out.ref = argv[++i];
    else if (a === "--root" && argv[i + 1]) out.root = argv[++i];
    else if (a === "--help" || a === "-h") out.mode = "help";
    else return { error: `unbekanntes Argument: ${a}` };
  }
  if (out.mode === "metric" && out.metric && !/^N([1-9]|1[0-9])$/.test(out.metric)) {
    return { error: `Messgröße ungültig: ${out.metric}` };
  }
  if (out.scope && !/^(hub|pwa)\/[^/]+$/.test(out.scope)) {
    return { error: `Scope ungültig: ${out.scope} (erwartet hub/<f> oder pwa/<f>)` };
  }
  return out;
}

function printStatus(metrics) {
  console.log(`${NAME} — Status (Ist → Ziel)`);
  for (const id of Object.keys(TARGETS)) {
    const m = metrics[id];
    const ok = m?.pending ? "…" : atTarget(m, id) ? "✓" : "·";
    console.log(`  ${ok} ${id}: ${formatValue(m)} → ${formatZiel(id)}`);
    const entries = m?.entries ?? [];
    const show = entries.slice(0, 8);
    for (const e of show) {
      if (typeof e === "string") console.log(`      - ${e}`);
      else if (e.path) console.log(`      - ${e.path}${e.lines != null ? ` (${e.lines})` : ""}${e.base ? ` extends ${e.base}` : ""}`);
      else console.log(`      - ${JSON.stringify(e)}`);
    }
    if (entries.length > show.length) console.log(`      … +${entries.length - show.length} weitere`);
  }
}

/** JSON ohne Riesen-Listen (N15/N12); Einträge gekürzt. */
function metricsForJson(metrics, { entryLimit = 50 } = {}) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [id, m] of Object.entries(metrics)) {
    const entries = m.entries ?? [];
    out[id] = {
      id,
      value: m.value,
      ...(m.hub != null ? { hub: m.hub } : {}),
      ...(m.pwa != null ? { pwa: m.pwa } : {}),
      ...(m.pending ? { pending: true, detail: m.detail } : {}),
      entryCount: entries.length,
      entries: entries.slice(0, entryLimit),
      ...(entries.length > entryLimit ? { entriesOmitted: entries.length - entryLimit } : {}),
    };
  }
  return out;
}

function loadN10(root) {
  // T112.6: N10 aus check:di (D4b unusedDeps)
  const script = join(root, "scripts/check-di.mjs");
  if (!existsSync(script)) return undefined;
  try {
    const r = spawnSync(process.execPath, [script, "--json"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
    if (r.status !== 0 && !r.stdout) return undefined;
    const parsed = JSON.parse(r.stdout || "{}");
    if (parsed.n10 && typeof parsed.n10.value === "number") return parsed.n10;
    if (Array.isArray(parsed.unusedDeps)) {
      return { value: parsed.unusedDeps.length, entries: parsed.unusedDeps };
    }
  } catch {
    /* pending */
  }
  return undefined;
}

export function run(argv = process.argv.slice(2), { tree, baseTree, n10 } = {}) {
  const args = parseArgs(argv);
  if (args.error) {
    console.error(`${NAME}: ${args.error}`);
    console.error(USAGE);
    return 2;
  }
  if (args.mode === "help") {
    console.log(USAGE);
    return 0;
  }

  const root = args.root;
  const current = tree ?? readWorkTree(root);
  // N10 einmal lesen; Arbeitsbaum und Basis vergleichen denselben Snapshot (Tests reichen ihn herein).
  const n10Snapshot = n10 ?? loadN10(root);
  const metrics = measure(current, { n10: n10Snapshot });

  if (args.mode === "status") {
    if (args.json) console.log(JSON.stringify({ ok: true, metrics: metricsForJson(metrics) }, null, 2));
    else printStatus(metrics);
    return 0;
  }

  if (args.mode === "metric") {
    const problems = metricProblems(metrics, args.metric, args.scope);
    if (args.json) {
      console.log(
        JSON.stringify(
          {
            ok: problems.length === 0,
            metric: args.metric,
            scope: args.scope,
            problems,
            snapshot: metricsForJson({ [args.metric]: metrics[args.metric] })[args.metric],
          },
          null,
          2,
        ),
      );
    } else {
      if (problems.length === 0) console.log(`${NAME}: ${args.metric}${args.scope ? `@${args.scope}` : ""} OK`);
      else {
        console.error(`${NAME}: ROT`);
        for (const p of problems) console.error(`  ${p}`);
      }
    }
    return problems.length === 0 ? 0 : 1;
  }

  if (args.mode === "note-1") {
    const problems = [
      ...note1Problems(metrics),
      ...densePwaAppImportLines(current).map(
        (h) => `import-konflikt: ${h.path}:${h.line} hat ${h.count} Namen (>3)`,
      ),
    ];
    if (args.json) console.log(JSON.stringify({ ok: problems.length === 0, problems, metrics: metricsForJson(metrics) }, null, 2));
    else if (problems.length === 0) console.log(`${NAME}: note-1 OK`);
    else {
      console.error(`${NAME}: note-1 ROT`);
      for (const p of problems) console.error(`  ${p}`);
    }
    return problems.length === 0 ? 0 : 1;
  }

  // ratchet
  let base;
  try {
    base = baseTree ?? measure(readRevision(root, args.ref), { n10: n10Snapshot });
  } catch (err) {
    console.error(`${NAME}: Basis ${args.ref} nicht lesbar: ${err instanceof Error ? err.message : err}`);
    return 2;
  }
  const problems = [
    ...ratchetProblems(metrics, base),
    ...densePwaAppImportLines(current).map(
      (h) => `import-konflikt: ${h.path}:${h.line} hat ${h.count} Namen (>3)`,
    ),
  ];
  if (args.json) {
    console.log(JSON.stringify({ ok: problems.length === 0, ref: args.ref, problems, metrics: metricsForJson(metrics) }, null, 2));
  } else if (problems.length === 0) console.log(`${NAME}: OK (≤ ${args.ref})`);
  else {
    console.error(`${NAME}: ROT gegenüber ${args.ref}`);
    for (const p of problems) console.error(`  ${p}`);
  }
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(run());
}
