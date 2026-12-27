#!/usr/bin/env node
/**
 * EPIC-P106 T106.1 — `check:core-migration` (Epic §3.2); npm-Skript bis PR B: `core-migration`.
 *
 * Ein Modul ist aus `packages/core` umgezogen, wenn dieses Skript es bestätigt —
 * nie, weil der Agent es meldet. Maßstab ist das eingefrorene Inventar
 * `.core-migration.json` (entsteht mit `--freeze <rev>`), dazu vier Obergrenzen
 * und sechs Regeln je Modul. Es löst `check-feature-moved.mjs` (P105 A9) ab.
 *
 * Aufruf: npm run <skript> -- <modus> [--root ORDNER]   (Skript bis PR B: core-migration)
 *   (ohne)           Arbeitsbaum gegen das Inventar: keine Obergrenze überschritten,
 *                    jedes Modul ohne Quelle erfüllt die Regeln 1–6, kein Modul
 *                    außerhalb des Inventars
 *   --moved <modul>  Regeln 1–6 für ein Modul (Gate je Umzugsaufgabe)
 *   --edges <modul>  das Modul importiert kein anderes core-Modul (T106.4)
 *   --status         immer grün; „k von 46 Modulen umgezogen, n Zeilen noch in core“
 *   --final          packages/core existiert nicht, nichts importiert @ancientvoid/core
 *   --freeze <rev>   Inventar für den Stand <rev> nach .core-migration.json schreiben
 *
 * Dateien kommen aus git: Arbeitsbaum über `git ls-files`, eingefrorener Stand über
 * `git cat-file`. Importe liest scanImports ohne Parser; der Test hält es mit dem
 * TypeScript-Parser gleich. Exit 0 grün, 1 rot, 2 Aufruf oder Inventar fehlerhaft.
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = "check:core-migration";
const INVENTORY = ".core-migration.json";
const CORE = "packages/core";
const CORE_SRC = `${CORE}/src`;
const CORE_MODULES = `${CORE_SRC}/modules`;
const CORE_TEST = `${CORE}/test`;
const HUB_MODULE_TESTS = "apps/hub/test/modules";
const PLATFORM = "platform";
const FEATURES = "apps/hub/src/features";
const COMPOSITION = "apps/hub/src/composition";
const FEATURE_TESTS = "apps/hub/test/features";
const ROUTE_CONTEXT = "apps/hub/src/route-context.ts";
const LEGACY = `${COMPOSITION}/legacy.ts`;
const CORE_PACKAGE = "@ancientvoid/core";
const DEFAULT_REF = "origin/main";
// Sperrklinke: Fehlerbehebungen in noch nicht umgezogenen Modulen dürfen core je PR um so viele
// Zeilen wachsen lassen; neue Fachlogik gehört nach features/ und sprengt die Grenze.
export const CORE_LINES_SLACK = 50;
const LAYERS = ["domain", "application", "infrastructure", "presentation"];
const FEATURE_ROOT_FILES = ["index.ts", "config.ts"];
const SOURCE_EXT = /\.[cm]?[jt]sx?$/;
const TEST_FILE = /\.test\.(?:ts|tsx|mts|mjs)$/;
// Zählregel §3.2 für Tests und Prüfungen. Zeilen wie in Tabelle 3.3 gezählt:
// `split("\n").length` je Datei — eine Datei mit Zeilenumbruch am Ende zählt eine mehr als `wc -l`.
const TEST_RE = /(?<![.\w$])(?:it|test)(?:\.(?:each\([^)]*\)|concurrent))?\s*\(/g;
const EXPECT_RE = /(?<![.\w$])expect\s*\(/g;
// Zählregel §3.2: einziger Sonderfall der Testzuordnung.
const EXTRA_TESTS = { search: [`${CORE_TEST}/transcript-search.test.ts`] };
// Was `--freeze <rev>` und die Sperrklinke aus einem Stand lesen.
const MEASURED = [`${CORE_SRC}/`, `${CORE_TEST}/`, `${HUB_MODULE_TESTS}/`, `${FEATURES}/`, ROUTE_CONTEXT, LEGACY];
const LIMITS = [
  ["coreLines", `Zeilen in ${CORE_SRC}`],
  ["modules", "Module"],
  ["edges", "Kanten zwischen core-Modulen"],
  ["featureFilesImportingCore", "Feature-Dateien mit Import von @ancientvoid/core"],
];
const COUNTS = [
  ["testFiles", "Testdateien"],
  ["tests", "Tests"],
  ["expects", "Prüfungen"],
];
const USAGE = "Aufruf: npm run <skript> -- [--moved <modul> | --edges <modul> | --status | --final | --freeze <rev>] [--ref REV] [--root ORDNER]";

/* ------------------------------------------------------------------ Importe lesen */

const REGEX_KEYWORDS = new Set(["return", "case", "typeof", "in", "of", "instanceof", "new", "delete", "void", "do", "else", "yield", "await", "throw"]);
const REGEX_OPERATORS = new Set(["=", "(", ",", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "<", ">", "~", "^"]);
// Bezeichner in einer Import-Klausel sind Unicode (`InferencePriorität`), deshalb `\p{ID_Continue}`.
// Nach dem Schlüsselwort steht Leerraum oder direkt `{`/`*` (minifiziert); ein nackter `import "x"` zählt BARE.
const STATIC_IMPORT_RE = /(?<![\w$.])(?:import|export)(?:\s+|(?=[{*]))[\p{ID_Continue}$*{},\s]*?\bfrom\s*(['"])([^'"]*)\1/gu;
const BARE_IMPORT_RE = /(?<![\w$.])import\s*(['"])([^'"]*)\1/g;
const DYNAMIC_IMPORT_RE = /(?<![\w$.])import\s*\(\s*(['"])([^'"]*)\1/g;
const KEYWORD_RE = /(?<![\w$.])(?:import|export)(?![\w$])/g;

/**
 * Beginnt an `out[index]` ein RegExp-Literal? Entscheidend ist das letzte Zeichen
 * davor: nach Operator, Klammer, Block, Schlüsselwort oder Dateianfang ja; nach
 * Wert, `)`, `]`, `++`, `--` nein (Division).
 */
function regexStarts(out, index) {
  let j = index - 1;
  while (j >= 0 && (out[j] === " " || out[j] === "\t")) j -= 1;
  if (j < 0) return true;
  const ch = out[j];
  if ((ch === "+" && out[j - 1] === "+") || (ch === "-" && out[j - 1] === "-")) return false;
  if (REGEX_OPERATORS.has(ch)) return true;
  if (/[)\]]/.test(ch)) return false;
  if (/[\w$]/.test(ch)) {
    let k = j;
    while (k >= 0 && /[\w$]/.test(out[k])) k -= 1;
    return REGEX_KEYWORDS.has(out.slice(k + 1, j + 1).join(""));
  }
  return false;
}

const masks = new Map();

/**
 * Gleiche Länge wie `source`: Kommentare und Inhalte von Zeichenketten stehen
 * auf Leerzeichen, Trennzeichen und Zeilenenden bleiben. Import-Suche auf dieser
 * Kopie trifft weder Kommentar- noch Textstellen; eine Trefferposition zeigt in
 * `source` zurück. `${…}` in Templates wird als Code gelesen, RegExp-Literale
 * übersprungen, damit ihre Anführungszeichen nicht als Zeichenketten zählen.
 */
export function maskSource(source) {
  // Die Guards lesen dieselbe Datei je Messgröße erneut (27.12.2026: 26.905 Aufrufe für 4.294 verschiedene Texte).
  let masked = masks.get(source);
  if (masked === undefined) masks.set(source, (masked = mask(source)));
  return masked;
}

function mask(source) {
  const out = source.split("");
  const n = source.length;
  /** @type {{ inExpression: boolean, depth: number }[]} */
  const templates = [];
  const blank = (i) => {
    if (i < n && out[i] !== "\n") out[i] = " ";
  };
  let i = 0;
  while (i < n) {
    const top = templates[templates.length - 1];
    if (top && !top.inExpression) {
      const c = source[i];
      if (c === "\\") {
        blank(i);
        blank(i + 1);
        i += 2;
      } else if (c === "`") {
        templates.pop();
        i += 1;
      } else if (c === "$" && source[i + 1] === "{") {
        blank(i);
        blank(i + 1);
        top.inExpression = true;
        top.depth = 0;
        i += 2;
      } else {
        if (c !== "\n") blank(i);
        i += 1;
      }
      continue;
    }
    const c = source[i];
    if (c === "/" && source[i + 1] === "/") {
      while (i < n && source[i] !== "\n") {
        blank(i);
        i += 1;
      }
    } else if (c === "/" && source[i + 1] === "*") {
      blank(i);
      blank(i + 1);
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        blank(i);
        i += 1;
      }
      blank(i);
      blank(i + 1);
      i += 2;
    } else if (c === '"' || c === "'") {
      i += 1;
      while (i < n && source[i] !== c && source[i] !== "\n") {
        if (source[i] === "\\") {
          blank(i);
          blank(i + 1);
          i += 2;
        } else {
          blank(i);
          i += 1;
        }
      }
      i += 1;
    } else if (c === "`") {
      templates.push({ inExpression: false, depth: 0 });
      i += 1;
    } else if (c === "/" && regexStarts(out, i)) {
      // Rumpf und öffnendes `/` weg; das schließende bleibt, damit ein folgendes `/` Division ist.
      blank(i);
      i += 1;
      let inClass = false;
      while (i < n) {
        const r = source[i];
        if (r === "\\") {
          blank(i);
          blank(i + 1);
          i += 2;
          continue;
        }
        if (r === "[") inClass = true;
        else if (r === "]") inClass = false;
        else if (r === "/" && !inClass) break;
        else if (r === "\n") break;
        blank(i);
        i += 1;
      }
      i += 1;
    } else if (top) {
      if (c === "{") top.depth += 1;
      else if (c === "}") {
        if (top.depth === 0) top.inExpression = false;
        else top.depth -= 1;
      }
      i += 1;
    } else {
      i += 1;
    }
  }
  return out.join("");
}

/**
 * Importe einer Datei: statische `import`/`export … from`-Anweisungen mit Spanne
 * der Anweisung und dynamische `import("…")` mit Spanne des Anführungszeichens.
 * `start`/`end` gelten für `source` selbst.
 *
 * @param {string} source
 * @returns {{ spec: string, start: number, end: number, dynamic: boolean }[]}
 */
export function scanImports(source) {
  const masked = maskSource(source);
  /** @type {{ spec: string, start: number, end: number, dynamic: boolean }[]} */
  const found = [];
  const take = (m, dynamic) => {
    const end = m.index + m[0].length;
    const spec = source.slice(end - m[2].length - 1, end - 1);
    let start = m.index;
    if (dynamic) start = end - m[2].length - 2;
    else {
      // Die Anweisung beginnt beim letzten Schlüsselwort, nicht bei einem `export { a }` davor.
      let keyword = null;
      for (const k of m[0].matchAll(KEYWORD_RE)) keyword = k;
      if (keyword) start += keyword.index;
    }
    found.push({ spec, start, end, dynamic });
  };
  for (const m of masked.matchAll(STATIC_IMPORT_RE)) take(m, false);
  for (const m of masked.matchAll(BARE_IMPORT_RE)) take(m, false);
  for (const m of masked.matchAll(DYNAMIC_IMPORT_RE)) take(m, true);
  return found.sort((a, b) => a.start - b.start);
}

/**
 * Felder der obersten Ebene von `interface RouteDeps` — der Service-Locator, den ADR-0146 abbaut.
 * Gezählt wird auf der maskierten Quelle, damit Kommentare und Zeichenketten nicht mitzählen.
 * Ein Feld beginnt am Zeilenanfang oder nach `;`/`,` auf Klammertiefe 0 mit Name, dann `?`, `:` oder `(`.
 * @returns {string[]}
 */
export function routeDepsFields(source) {
  const masked = maskSource(source);
  const head = /\binterface\s+RouteDeps\b[^{]*\{/.exec(masked);
  if (!head) return [];
  const fields = [];
  let depth = 0;
  let atStart = true;
  for (let i = head.index + head[0].length; i < masked.length; i += 1) {
    const c = masked[i];
    if (c === "{" || c === "(" || c === "[") depth += 1;
    else if (c === "}" || c === ")" || c === "]") {
      if (depth === 0) break;
      depth -= 1;
    } else if (depth === 0 && (c === "\n" || c === ";" || c === ",")) atStart = true;
    else if (depth === 0 && atStart && /[A-Za-z_$]/.test(c)) {
      const member = /^(?:readonly\s+)?([A-Za-z_$][\w$]*)\s*\??\s*[:(]/.exec(masked.slice(i, i + 200));
      if (member) fields.push(member[1]);
      atStart = false;
    } else if (!/\s/.test(c)) atStart = false;
  }
  return fields;
}

/** Importiert die Datei `@ancientvoid/core` (auch einen Unterpfad davon)? */
export function importsCore(source) {
  return scanImports(source).some((i) => i.spec === CORE_PACKAGE || i.spec.startsWith(`${CORE_PACKAGE}/`));
}

/**
 * Datei ohne Importzeilen: statische Importe verschwinden mitsamt ihrer Zeile,
 * der Spezifizierer eines dynamischen `import()` wird neutralisiert — genau die
 * Stellen, die scripts/move-feature.mjs umschreibt. Alles andere muss gleich bleiben.
 */
export function withoutImports(source) {
  const text = source.replace(/\r\n?/g, "\n");
  /** @type {[number, number, string][]} */
  const edits = [];
  for (const imp of scanImports(text)) {
    if (imp.dynamic) {
      edits.push([imp.end - imp.spec.length - 1, imp.end - 1, "…"]);
      continue;
    }
    const end = imp.end + (/^[ \t]*;/.exec(text.slice(imp.end))?.[0].length ?? 0);
    let start = imp.start;
    while (start > 0 && (text[start - 1] === " " || text[start - 1] === "\t")) start -= 1;
    const atLineStart = start === 0 || text[start - 1] === "\n";
    let stop = end;
    while (stop < text.length && (text[stop] === " " || text[stop] === "\t")) stop += 1;
    const atLineEnd = stop === text.length || text[stop] === "\n";
    edits.push(atLineStart && atLineEnd ? [start, Math.min(stop + 1, text.length), ""] : [imp.start, imp.end, ""]);
  }
  let out = text;
  for (const [start, end, replacement] of edits.sort((a, b) => b[0] - a[0])) {
    out = `${out.slice(0, start)}${replacement}${out.slice(end)}`;
  }
  return out;
}

const digest = (text) => createHash("sha256").update(withoutImports(text)).digest("hex");
const count = (text, re) => (text.match(re) ?? []).length;
const countLines = (text) => text.split("\n").length;
const sum = (xs) => xs.reduce((n, x) => n + x, 0);
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/* ------------------------------------------------------------------ Dateien aus git */

/**
 * Ein Dateibaum: `paths` repo-relativ (posix, sortiert), dazu `has` und `text`.
 * @typedef {{ paths: string[], has: (path: string) => boolean, text: (path: string) => string }} Tree
 */

const makeTree = (paths, text) => {
  const set = new Set(paths);
  return { paths: paths.sort(byText), has: (p) => set.has(p), text };
};

function gitText(root, args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args[0]} in ${root}: ${(r.stderr || r.stdout || "").trim() || "fehlgeschlagen"}`);
  return r.stdout;
}

/** Arbeitsbaum: was git kennt oder als neu und nicht ignoriert sieht, und was auf der Platte liegt. */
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

/** Stand einer Revision; gelesen werden nur die Pfade, die die Messung braucht. */
export function readRevision(root, sha) {
  const paths = gitText(root, ["ls-tree", "-r", "--name-only", "-z", sha])
    .split("\0")
    .filter((p) => MEASURED.some((prefix) => p.startsWith(prefix)));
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
  return makeTree(paths, (p) => {
    const t = texts.get(p);
    if (t === undefined) throw new Error(`${p} liegt außerhalb dessen, was --freeze liest`);
    return t;
  });
}

/** Baum aus einem Objekt Pfad → Inhalt; für Fixture-Tests. */
export function treeOf(files) {
  return makeTree(Object.keys(files), (p) => files[p]);
}

const under = (tree, prefix) => tree.paths.filter((p) => p.startsWith(prefix));
const hasFiles = (tree, dir) => tree.paths.some((p) => p.startsWith(`${dir}/`));
const linesIn = (tree, prefix) => sum(under(tree, prefix).map((p) => countLines(tree.text(p))));
const placeHasFiles = (tree, place) => (place.endsWith("/") ? hasFiles(tree, place.slice(0, -1)) : tree.has(place));

/* ------------------------------------------------------------------ Messung */

const sourceDir = (module) => (module === PLATFORM ? `${CORE_SRC}/${PLATFORM}` : `${CORE_MODULES}/${module}`);

/**
 * Was ein Modul in core hat: Quelle und Testpfade. Ordner enden auf `/`,
 * Einzeldateien nicht. Testzuordnung nach der Zählregel §3.2.
 */
const placesOf = (module) => [
  `${sourceDir(module)}/`,
  `${CORE_TEST}/modules/${module}/`,
  `${CORE_TEST}/modules/${module}.test.ts`,
  `${CORE_TEST}/${module}/`,
  `${CORE_TEST}/${module}.test.ts`,
  `${HUB_MODULE_TESTS}/${module}/`,
  ...(EXTRA_TESTS[module] ?? []),
];

/** Testdateien eines Moduls an den Testpfaden aus core und dem Hub. */
const testFilesOf = (tree, module) =>
  placesOf(module)
    .flatMap((place) => (place.endsWith("/") ? under(tree, place) : tree.has(place) ? [place] : []))
    .filter((p) => TEST_FILE.test(p))
    .sort(byText);

function targetModule(file, spec) {
  if (!spec.startsWith(".")) return null;
  const target = posix.normalize(posix.join(posix.dirname(file), spec.split(/[?#]/, 1)[0]));
  return target.startsWith(`${CORE_MODULES}/`) ? target.slice(CORE_MODULES.length + 1).split("/")[0] : null;
}

function testCounts(tree, prefix) {
  const texts = under(tree, prefix).filter((p) => TEST_FILE.test(p)).map((p) => tree.text(p));
  return { testFiles: texts.length, tests: sum(texts.map((t) => count(t, TEST_RE))), expects: sum(texts.map((t) => count(t, EXPECT_RE))) };
}

/** Heutiger Stand: Module in core, Zeilen, Kanten zwischen ihnen, Feature-Dateien mit core-Import. */
export function survey(tree) {
  const modulePaths = under(tree, `${CORE_MODULES}/`);
  const modules = [...new Set(modulePaths.map((p) => p.slice(CORE_MODULES.length + 1).split("/")[0]))].sort(byText);
  const seen = new Set();
  /** @type {{ from: string, to: string, file: string, spec: string }[]} */
  const edges = [];
  for (const file of modulePaths) {
    if (!SOURCE_EXT.test(file)) continue;
    const from = file.slice(CORE_MODULES.length + 1).split("/")[0];
    for (const { spec } of scanImports(tree.text(file))) {
      const to = targetModule(file, spec);
      if (!to || to === from || seen.has(`${from}/${to}`)) continue;
      seen.add(`${from}/${to}`);
      edges.push({ from, to, file, spec });
    }
  }
  const featureFiles = under(tree, `${FEATURES}/`).filter((p) => SOURCE_EXT.test(p) && importsCore(tree.text(p)));
  return {
    modules,
    coreLines: linesIn(tree, `${CORE_SRC}/`),
    edges,
    featureFiles,
    routeDeps: tree.has(ROUTE_CONTEXT) ? routeDepsFields(tree.text(ROUTE_CONTEXT)) : [],
    legacyLines: tree.has(LEGACY) ? countLines(tree.text(LEGACY)) : 0,
  };
}

const measuredLimits = (s) => ({ coreLines: s.coreLines, modules: s.modules.length, edges: s.edges.length, featureFilesImportingCore: s.featureFiles.length });

/** Inventar für einen Stand: je Modul Zeilen, Tests und Prüfungen nebst Abdruck jeder Testdatei. */
export function buildInventory(tree, frozenAt) {
  const s = survey(tree);
  const modules = [...s.modules, ...(hasFiles(tree, sourceDir(PLATFORM)) ? [PLATFORM] : [])].sort(byText);
  return {
    frozenAt,
    limits: measuredLimits(s),
    testChanges: [],
    modules: modules.map((module) => {
      const tests = testFilesOf(tree, module);
      const texts = tests.map((p) => tree.text(p));
      return {
        module,
        feature: module === PLATFORM ? null : module,
        lines: linesIn(tree, `${sourceDir(module)}/`),
        testFiles: tests.length,
        tests: sum(texts.map((t) => count(t, TEST_RE))),
        expects: sum(texts.map((t) => count(t, EXPECT_RE))),
        originalTests: Object.fromEntries(tests.map((p, i) => [p, digest(texts[i])])),
      };
    }),
  };
}

/* ------------------------------------------------------------------ Inventar */

/** Lesbare Form prüfen; alles, was ein Check still falsch läse, ist ein Fehler. */
export function parseInventory(raw) {
  let inv = raw;
  if (typeof raw === "string") {
    try {
      inv = JSON.parse(raw);
    } catch (e) {
      throw new Error(`${INVENTORY} ist kein gültiges JSON: ${e.message}`, { cause: e });
    }
  }
  const fail = (detail) => {
    throw new Error(`${INVENTORY} ist fehlerhaft: ${detail}`);
  };
  if (inv === null || typeof inv !== "object") fail("Objekt erwartet");
  if (typeof inv.frozenAt !== "string" || inv.frozenAt === "") fail("frozenAt fehlt");
  for (const [key] of LIMITS) {
    if (!Number.isInteger(inv.limits?.[key]) || inv.limits[key] < 0) fail(`limits.${key} muss eine Zahl ≥ 0 sein`);
  }
  if (!Array.isArray(inv.testChanges) || inv.testChanges.some((p) => typeof p !== "string")) fail("testChanges muss eine Liste von Pfaden sein");
  if (!Array.isArray(inv.modules) || inv.modules.length === 0) fail("modules fehlt");
  const names = new Set();
  const frozen = new Set();
  for (const m of inv.modules) {
    if (m === null || typeof m !== "object" || typeof m.module !== "string") fail("modules: Eintrag ohne Namen");
    if (names.has(m.module)) fail(`${m.module} steht doppelt`);
    names.add(m.module);
    if (m.feature !== null && typeof m.feature !== "string") fail(`${m.module}: feature muss ein Name oder null sein`);
    for (const [key] of [["lines"], ...COUNTS]) {
      if (!Number.isInteger(m[key]) || m[key] < 0) fail(`${m.module}: ${key} muss eine Zahl ≥ 0 sein`);
    }
    for (const [p, sha] of Object.entries(m.originalTests ?? {})) {
      if (!/^[0-9a-f]{64}$/.test(sha)) fail(`${m.module}: kein Abdruck für ${p}`);
      frozen.add(p);
    }
  }
  for (const p of inv.testChanges) if (!frozen.has(p)) fail(`testChanges: ${p} ist keine eingefrorene Testdatei`);
  return inv;
}

const loadInventory = (root) => parseInventory(readFileSync(join(root, INVENTORY), "utf8"));
const inventoryModule = (inventory, name) => inventory.modules.find((m) => m.module === name);

/* ------------------------------------------------------------------ Regeln */

/**
 * Die sechs Regeln aus §3.2 für ein Modul; leer = umgezogen.
 * @param {Tree} tree
 */
export function movedProblems(tree, inventory, name) {
  const entry = inventoryModule(inventory, name);
  if (entry === undefined) throw new Error(`${name} ist kein Modul des Inventars`);
  const f = entry.feature;
  const problems = [];
  // 1 — Quelle und Testpfade sind weg
  for (const place of placesOf(name)) {
    if (placeHasFiles(tree, place)) problems.push(`Regel 1 — ${place} enthält noch Dateien, z. B. ${place.endsWith("/") ? under(tree, place)[0] : place}`);
  }
  // 2 — nur die vier Schichten, dazu höchstens index.ts und config.ts
  const prefix = `${FEATURES}/${f}/`;
  const files = under(tree, prefix);
  for (const p of files) {
    const rel = p.slice(prefix.length);
    if (!LAYERS.some((l) => rel.startsWith(`${l}/`)) && !FEATURE_ROOT_FILES.includes(rel)) problems.push(`Regel 2 — außerhalb der vier Schichten: ${p}`);
  }
  // 3 — weder Import von core noch Erwähnung von RouteDeps
  for (const p of files) {
    const text = SOURCE_EXT.test(p) ? tree.text(p) : "";
    if (importsCore(text)) problems.push(`Regel 3 — importiert ${CORE_PACKAGE}: ${p}`);
    if (/\bRouteDeps\b/.test(text)) problems.push(`Regel 3 — nennt RouteDeps: ${p}`);
  }
  // 4 — Bindung im Composition Root
  if (!tree.has(`${COMPOSITION}/${f}.ts`)) problems.push(`Regel 4 — ${COMPOSITION}/${f}.ts fehlt`);
  // 5 — mindestens die Testdateien, Tests und Prüfungen aller Module mit diesem Ziel
  const aimed = inventory.modules.filter((m) => m.feature === f);
  const have = testCounts(tree, `${FEATURE_TESTS}/${f}/`);
  for (const [key, label] of COUNTS) {
    const need = sum(aimed.map((m) => m[key]));
    if (have[key] < need) problems.push(`Regel 5 — unter ${FEATURE_TESTS}/${f}/: ${label} ${have[key]} < ${need}`);
  }
  // 6 — jede eingefrorene Testdatei liegt unverändert (ohne Importzeilen) vor
  const prints = new Set(under(tree, `${FEATURE_TESTS}/${f}/`).filter((p) => TEST_FILE.test(p)).map((p) => digest(tree.text(p))));
  for (const [p, sha] of Object.entries(entry.originalTests)) {
    if (!inventory.testChanges.includes(p) && !prints.has(sha)) problems.push(`Regel 6 — keine Datei unter ${FEATURE_TESTS}/${f}/ entspricht ${p}`);
  }
  return problems;
}

/** Kanten eines Moduls zu anderen core-Modulen; leer = keine. */
export const edgeProblems = (tree, name) =>
  survey(tree)
    .edges.filter((e) => e.from === name)
    .map((e) => `${e.file} importiert ${e.spec} → Modul ${e.to}`);

function limitProblems(tree, inventory) {
  const s = survey(tree);
  const problems = [];
  for (const [key, label] of LIMITS) {
    const value = measuredLimits(s)[key];
    if (value > inventory.limits[key]) problems.push(`Obergrenze ${label}: ${value} > ${inventory.limits[key]}`);
  }
  const known = new Set(inventory.modules.map((m) => m.module));
  for (const m of s.modules) if (!known.has(m)) problems.push(`Modul außerhalb des Inventars: ${CORE_MODULES}/${m}`);
  // Neben `modules/` und platform hat core/src keinen weiteren Ordner; index.ts steht lose.
  const folders = new Set(
    under(tree, `${CORE_SRC}/`)
      .filter((p) => p.slice(CORE_SRC.length + 1).includes("/"))
      .map((p) => p.slice(CORE_SRC.length + 1).split("/")[0]),
  );
  for (const top of folders) if (top !== "modules" && !known.has(top)) problems.push(`Ordner außerhalb des Inventars: ${CORE_SRC}/${top}`);
  return problems;
}

/**
 * Sperrklinke gegen den Vergleichsstand (in CI: main): Module, Kanten, Feature-Dateien mit
 * core-Import, Felder in `RouteDeps` und Zeilen in `legacy.ts` dürfen nicht steigen; core darf um
 * höchstens CORE_LINES_SLACK Zeilen wachsen. Jeder gemergte Umzug senkt so die Latte für alle
 * folgenden PRs, ohne dass jemand das Inventar anfasst. Leer = grün.
 * @param {Tree} tree
 * @param {Tree} baseTree
 */
export function ratchetProblems(tree, baseTree, ref = DEFAULT_REF) {
  const now = survey(tree);
  const base = survey(baseTree);
  const problems = [];
  const grown = (label, a, b, added, hint = "") => {
    if (a > b) problems.push(`Sperrklinke ${label}: ${a} > ${b} auf ${ref}${added.length > 0 ? ` — neu: ${added.join(", ")}` : ""}${hint}`);
  };
  const notIn = (xs, ys) => xs.filter((x) => !ys.includes(x));
  const edgeName = (e) => `${e.from} → ${e.to}`;
  grown("Module", now.modules.length, base.modules.length, notIn(now.modules, base.modules));
  grown("Kanten zwischen core-Modulen", now.edges.length, base.edges.length, notIn(now.edges.map(edgeName), base.edges.map(edgeName)));
  grown(`Feature-Dateien mit Import von ${CORE_PACKAGE}`, now.featureFiles.length, base.featureFiles.length, notIn(now.featureFiles, base.featureFiles));
  grown("Felder in RouteDeps", now.routeDeps.length, base.routeDeps.length, notIn(now.routeDeps, base.routeDeps),
    `. Den Dienst bekommt sein Nutzer über die eigene Registrierung aus ${COMPOSITION}/<f>.ts, nicht über RouteDeps.`);
  grown(`Zeilen in ${LEGACY}`, now.legacyLines, base.legacyLines, [], `. Verdrahtung gehört nach ${COMPOSITION}/<f>.ts.`);
  if (now.coreLines > base.coreLines + CORE_LINES_SLACK) {
    problems.push(`Sperrklinke Zeilen in ${CORE_SRC}: ${now.coreLines} > ${base.coreLines} + ${CORE_LINES_SLACK} auf ${ref}`);
  }
  return problems;
}

/** Der Check ohne Modus — Obergrenzen, Module ohne Quelle, Inventar. Leer = grün. */
export function defaultProblems(tree, inventory) {
  const problems = limitProblems(tree, inventory);
  for (const m of inventory.modules) {
    // Solange die Quelle da ist, ist das Modul nicht umgezogen und hier nichts zu prüfen.
    if (hasFiles(tree, sourceDir(m.module))) continue;
    // Ohne Quelle müssen die Regeln stimmen; platform hat kein Ziel-Feature und braucht nur Regel 1.
    const found =
      m.module === PLATFORM
        ? placesOf(PLATFORM).filter((place) => placeHasFiles(tree, place)).map((place) => `Regel 1 — ${place} enthält noch Dateien`)
        : movedProblems(tree, inventory, m.module);
    problems.push(...found.map((p) => `${m.module}: ${p}`));
  }
  return problems;
}

/** Stand für `--status`. */
export function statusOf(tree, inventory) {
  const modules = inventory.modules.filter((m) => m.module !== PLATFORM);
  /** @type {string[]} */
  const moved = [];
  /** @type {string[]} */
  const open = [];
  /** @type {{ module: string, problems: string[] }[]} */
  const incomplete = [];
  for (const m of modules) {
    if (hasFiles(tree, sourceDir(m.module))) open.push(m.module);
    else {
      const problems = movedProblems(tree, inventory, m.module);
      if (problems.length === 0) moved.push(m.module);
      else incomplete.push({ module: m.module, problems });
    }
  }
  const s = survey(tree);
  return {
    moved,
    open,
    incomplete,
    total: modules.length,
    platformLeft: inventory.modules.some((m) => m.module === PLATFORM) && placesOf(PLATFORM).some((place) => placeHasFiles(tree, place)),
    linesInCore: s.coreLines,
    routeDepsFields: s.routeDeps.length,
    legacyLines: s.legacyLines,
    limits: LIMITS.map(([key, label]) => `${label} ${measuredLimits(s)[key]}/${inventory.limits[key]}`),
  };
}

/** `--final`: Ziel des Epics. Leer = grün. */
export function finalProblems(tree) {
  const problems = [];
  const core = under(tree, `${CORE}/`);
  if (core.length > 0) problems.push(`${CORE} existiert noch: ${core.length} Datei(en), z. B. ${core[0]}`);
  for (const p of tree.paths) {
    if (SOURCE_EXT.test(p) && importsCore(tree.text(p))) problems.push(`importiert noch ${CORE_PACKAGE}: ${p}`);
  }
  return problems;
}

/* ------------------------------------------------------------------ CLI */

export function parseArgs(argv) {
  /** @type {{ root: string, ref: string, mode: string, value?: string }} */
  const opts = { root: REPO, ref: DEFAULT_REF, mode: "default" };
  const modesWithArgument = { "--moved": "moved", "--edges": "edges", "--freeze": "freeze" };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--root" || a === "--ref" || Object.hasOwn(modesWithArgument, a)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("-")) throw new Error(`${a} braucht ein Argument\n${USAGE}`);
      if (a === "--root") opts.root = resolve(value);
      else if (a === "--ref") opts.ref = value;
      else {
        opts.mode = modesWithArgument[a];
        opts.value = value;
      }
      i += 1;
    } else if (a === "--status" || a === "--final") opts.mode = a.slice(2);
    else throw new Error(`unbekanntes Argument: ${a}\n${USAGE}`);
  }
  return opts;
}

const print = (problems, ok) => {
  if (problems.length === 0) {
    console.log(`${NAME}: OK — ${ok}`);
    return;
  }
  console.error(`${NAME}: ROT — ${problems.length} Befund(e)`);
  for (const p of problems) console.error(`  ${p}`);
  process.exitCode = 1;
};

function run(opts) {
  const root = opts.root;
  const inventoryPath = join(root, INVENTORY);
  if (opts.mode === "freeze") {
    let sha;
    try {
      sha = gitText(root, ["rev-parse", "--verify", "--quiet", `${opts.value}^{commit}`]).trim();
    } catch {
      throw new Error(`unbekannter Stand: ${opts.value}`);
    }
    if (existsSync(inventoryPath)) throw new Error(`${INVENTORY} existiert bereits — das Inventar ist eingefroren. Bewusst neu einfrieren heißt: ein Mensch entfernt die Datei.`);
    const inventory = buildInventory(readRevision(root, sha), sha);
    writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`);
    const e = inventory.modules;
    console.log(
      `${NAME}: Inventar für ${sha} nach ${INVENTORY} geschrieben — ${e.length} Einträge, ` +
        `${sum(e.map((m) => m.lines))} Zeilen, ${sum(e.map((m) => m.testFiles))} Testdateien, ` +
        `${sum(e.map((m) => m.tests))} Tests, ${sum(e.map((m) => m.expects))} Prüfungen`,
    );
    console.log(`  Obergrenzen: ${LIMITS.map(([key, label]) => `${label} ${inventory.limits[key]}`).join(" · ")}`);
    return;
  }
  const tree = readWorkTree(root);
  if (opts.mode === "final") {
    print(finalProblems(tree), `${CORE} ist weg, nichts importiert ${CORE_PACKAGE}`);
    return;
  }
  if (!existsSync(inventoryPath)) {
    throw new Error(`${INVENTORY} fehlt in ${root} — das Inventar entsteht einmalig mit --freeze <rev> (EPIC-P106 T106.1, PR B)`);
  }
  const inventory = loadInventory(root);
  if (opts.mode === "moved" || opts.mode === "edges") {
    const entry = inventoryModule(inventory, opts.value);
    if (entry === undefined) throw new Error(`${opts.value} ist kein Modul des Inventars`);
    if (opts.mode === "moved" && entry.feature === null) {
      throw new Error(`${opts.value} hat kein Ziel-Feature — es verteilt sich auf Composition, shared/logging und Features (T106.65); am Ende gilt --final`);
    }
    const problems = opts.mode === "moved" ? movedProblems(tree, inventory, opts.value).map((p) => `${opts.value}: ${p}`) : edgeProblems(tree, opts.value);
    print(problems, opts.mode === "moved" ? `${opts.value} ist umgezogen (Regeln 1–6)` : `${opts.value} importiert kein anderes core-Modul`);
    return;
  }
  if (opts.mode === "status") {
    const s = statusOf(tree, inventory);
    console.log(`${NAME}: ${s.moved.length} von ${s.total} Modulen umgezogen, ${s.linesInCore} Zeilen noch in core`);
    console.log(`  offen (${s.open.length}): ${s.open.join(", ") || "—"}`);
    console.log(`  unvollständig (${s.incomplete.length}): ${s.incomplete.map((i) => i.module).join(", ") || "—"}`);
    for (const i of s.incomplete) for (const p of i.problems) console.log(`    ${i.module}: ${p}`);
    console.log(`  platform: ${s.platformLeft ? "noch in core" : "weg"}`);
    console.log(`  Obergrenzen heute/Grenze: ${s.limits.join(" · ")}`);
    console.log(`  Sperrklinke heute: Felder in RouteDeps ${s.routeDepsFields} · Zeilen in ${LEGACY} ${s.legacyLines}`);
    return;
  }
  const problems = defaultProblems(tree, inventory);
  const base = ratchetBase(root, opts.ref);
  if (base === null) console.log(`${NAME}: Sperrklinke übersprungen — ${opts.ref} ist hier nicht auflösbar`);
  else problems.push(...ratchetProblems(tree, readRevision(root, base), opts.ref));
  print(
    problems,
    `Obergrenzen eingehalten, jedes Modul ohne Quelle erfüllt die Regeln, kein Modul außerhalb des Inventars (${inventory.modules.length} Einträge)` +
      (base === null ? "" : `, nichts gewachsen gegenüber ${opts.ref}`),
  );
}

/**
 * Vergleichsstand der Sperrklinke: der Abzweig von `ref`, damit ein veralteter Zweig nur an seinen
 * eigenen Änderungen gemessen wird (in CI ist das der Stand von main). null, wenn `ref` fehlt.
 */
function ratchetBase(root, ref) {
  let sha;
  try {
    sha = gitText(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]).trim();
  } catch {
    return null;
  }
  try {
    return gitText(root, ["merge-base", "HEAD", sha]).trim();
  } catch {
    return sha;
  }
}

function main() {
  try {
    run(parseArgs(process.argv.slice(2)));
  } catch (e) {
    console.error(`${NAME}: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
