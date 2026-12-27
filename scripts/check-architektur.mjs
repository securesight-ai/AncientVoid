#!/usr/bin/env node
/**
 * EPIC-P112 T112.1 — `check:architektur` (Epic §3.2).
 *
 * Misst N1–N19 und N20 gegen die Zielwerte und sperrt Rückschritte gegenüber
 * `origin/main` (oder `--ref`). Ohne Parser; Importe über scanImports/
 * maskSource aus check-core-migration; LIMITS aus check-max-lines (Import-
 * Nachweis, Zählung der Ausnahmen bleibt dateibasiert).
 *
 * N19 (T112.118, AC-P112-9) misst wie N6, nur in der Schicht darüber: Hub-
 * `presentation/` mit Wertimport, `require` oder `import()` aus der I/O-Liste;
 * PWA-`presentation/` mit Browser-I/O als Wert. Globales `fetch(` im Hub zählt
 * in N6, in N19 nicht (Epic T112.118 nennt nur den Wertimport).
 *
 * N21 bis N25 (T112.148, Stufe F) kommen aus dem TypeScript-Scanner
 * `check-application.mjs`: Umgebung in `application/`/`domain/` (N21), Zustand
 * in Hub-`presentation/` (N22), I/O in Hub-`presentation/` (N23), Typ-Umgehungen
 * an den PWA-Nähten (N24), Client-Aufrufe in PWA-`presentation/` (N25), das globale
 * `fetch` als Wert in Hub-Features — Rückfall `cfg.fetch ?? fetch`, Alias, Kurzform (N26).
 * N23 und N25 haben einen Höchstwert statt 0: N25 zählt Client-Aufrufe sowie `await`, `.then(` und `.catch(` in PWA-`presentation/`;
 * der Stand (23.12.: neun Browser-API-Fälle: dynamische Importe, Kamera) bzw. bei Einführung, gemessen auf
 * `0536168f9`; sinken dürfen sie immer.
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
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { maskSource, routeDepsFields, scanImports, treeOf } from "./check-core-migration.mjs";
import { findings as applicationFindings, heldFindings, problems as applicationProblems } from "./check-application.mjs";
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
  N20: 0,
  // T112.148 (Stufe F): N23 und N25 haben einen Höchstwert — den Stand bei Einführung; sinken dürfen sie immer.
  N21: 0,
  N22: 0,
  N23: { max: 30 },
  N24: 0,
  N25: { max: 9 },
  N26: 0,
});

const LIST_IDS = new Set(["N6", "N7", "N8", "N9", "N10", "N11", "N15", "N16", "N19", "N20", "N21", "N22", "N23", "N24", "N26"]);
/** Regeln aus check-application.mjs je Messgröße; die ersten vier Wörter einer Fundstelle sind Pfad, Regel, Funktion, Ziel. */
const RULES_OF = { N21: ["Umgebung"], N22: ["Klasse", "Modulvariable", "Modulspeicher"], N24: ["Typumgehung"] };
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

/** AC-P123-15: Das Etikett einer Session leitet der Hub ab (`deriveSessionStand` in den Contracts). In der PWA hat die Ableitung nichts zu suchen, egal unter welchem `derive…Stand…`-Namen; die PWA zeigt nur. */
const STAND_DERIVATION_RE = /deriveSessionStand|\b(?:function|const|let)\s+derive\w*Stand\w*/;
const COMMENT_ONLY_RE = /^\s*(?:\*|\/\/|\/\*)/;

export function standDerivationHits(tree) {
  /** @type {{ path: string, line: number }[]} */
  const hits = [];
  for (const p of tree.paths) {
    if (!p.startsWith(`${PWA_SRC}/`) || !/[.]tsx?$/.test(p) || TEST_FILE.test(p)) continue;
    let text;
    try {
      text = tree.text(p);
    } catch {
      continue;
    }
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      // Ein Kommentar darf den Namen nennen; ein Aufruf oder eine Definition ist Code.
      if (COMMENT_ONLY_RE.test(lines[i])) continue;
      if (STAND_DERIVATION_RE.test(lines[i])) hits.push({ path: p, line: i + 1 });
    }
  }
  return hits;
}

const standDerivationProblems = (tree) =>
  standDerivationHits(tree).map((h) => `ableitung-in-der-pwa: ${h.path}:${h.line} leitet das Etikett einer Session ab — die Wahrheit leitet der Hub (AC-P123-15)`);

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

/* ------------------------------------------------------------------ PWA: Bezeichner als Wert (T112.118) */
//
// N6 (application/, domain/) und N19 (presentation/) der PWA zählen `fetch`,
// `WebSocket`, `EventSource`, `localStorage`, `sessionStorage` und `indexedDB`
// nur als Wert: gelesen, aufgerufen, übergeben.
//   gezählt:    `fetch(`, `WebSocket.OPEN`, `typeof EventSource`, `x = sessionStorage`,
//               Kurzform `{ fetch }`, Eigenschaft des globalen Objekts
//               (`globalThis.fetch`, `window.localStorage`, `self.sessionStorage`)
//   nicht:      Kommentar, Zeichenkette, Template-Text, RegExp, JSX-Text;
//               Typposition (Annotation, as, satisfies, type/interface,
//               Erbe einer Klasse, Typargument, import type); Schlüssel eines
//               Objektliterals (`fetch:`); deklarierter Name (Property, Methode,
//               Variable, Parameter, Funktion, Klasse, Import/Export, Label);
//               Eigenschaft eines anderen Objekts (`client.fetch`)
//
// Ohne Parser: maskSource räumt Kommentar, Zeichenkette und RegExp; ein Lexikon
// der maskierten Quelle, ein Klammerstapel und ein Typ-Überspringer ordnen jede
// Stelle ein. Der Test hält die Treffer mit dem TypeScript-Parser gleich (wie
// scanImports). Ein lokaler Name, der einen Schatten wirft (`(fetch) => fetch`),
// ist ohne Gültigkeitsanalyse nicht zu unterscheiden und zählt als Wert.

const PWA_IO_SET = new Set(PWA_IO_IDENTS);
const PWA_GLOBAL_OBJECTS = new Set(["globalThis", "window", "self"]);
const IO_TOKEN_RE = /[A-Za-z_$][\w$]*|\d[\w.]*|\.\.\.|=>|\?\.|\?\?|===|!==|==|!=|<=|>=|&&|\|\||\*\*|\+\+|--|[^\s]/g;
const IDENT_RE = /^[A-Za-z_$][\w$]*$/;
const QUOTES = new Set(['"', "'", "`"]);
const OPENERS = new Set(["(", "[", "{"]);
/** Modifikator vor einem Member; `*` ist eine Generator-Methode. */
const MEMBER_MODIFIERS = new Set(["public", "private", "protected", "readonly", "static", "abstract", "override", "declare", "async", "get", "set", "accessor", "*"]);
const MEMBER_START = new Set(["{", ",", ";", "}"]);
const DECL_VARS = new Set(["let", "const", "var"]);
/** Schlüsselwort direkt vor einem deklarierten Namen. */
const DECL_NAME_HEADS = new Set(["let", "const", "var", "using", "function", "class", "interface", "type", "enum", "namespace", "module", "break", "continue"]);
/** Nach diesen Schlüsselwörtern endet kein Ausdruck. */
const NO_EXPRESSION_END = new Set(["return", "typeof", "new", "await", "yield", "case", "in", "of", "instanceof", "delete", "void", "do", "else", "throw", "export", "default", "break", "continue"]);
const STATEMENT_HEADS = new Set([...DECL_VARS, "function", "class", "interface", "enum", "namespace", "module", "export", "import", "if", "for", "while", "switch", "return", "throw", "try", "break", "continue", "do", "with", "debugger", "abstract", "declare", "using"]);
const TYPE_PREFIX = new Set(["keyof", "typeof", "readonly", "infer", "unique", "abstract", "new", "asserts", "|", "&"]);
const CONTROL_HEADS = new Set(["if", "while", "for", "switch", "with"]);
const PATTERN_STARTS = ["{", "[", ",", ":"];
const PATTERN_ENDS = [",", "}", "]", "=", ":"];
const CLOSER_OF = { "(": ")", "[": "]", "{": "}" };
/** Davor beginnt im selben Rahmen eine Anweisung, auch ohne Zeilenwechsel. */
const STATEMENT_BEFORE = [";", "{", "}", "export", "default", "else", ")", "do", "declare"];

/**
 * Maskierte Quelle. In `.tsx` liest maskSource `</` und `/>` als RegExp-Anfang
 * und blankt bis zum Zeilenende; die beiden Schrägstriche werden vorher auf
 * Leerzeichen gesetzt (gleiche Länge, in Zeichenkette und Kommentar ohne Wirkung).
 */
function maskSourceOf(source, tsx) {
  if (!tsx) return { masked: maskSource(source), raw: source };
  let raw = source;
  for (let pass = 0; pass < 8; pass += 1) {
    const masked = maskSource(raw);
    const chars = raw.split("");
    let changed = false;
    for (let i = 0; i < chars.length; i += 1) {
      if (raw[i] !== "/" || masked[i] !== " ") continue;
      if (raw[i + 1] === ">" || raw[i - 1] === "<") {
        chars[i] = " ";
        changed = true;
      }
    }
    if (!changed) return { masked, raw };
    raw = chars.join("");
  }
  return { masked: maskSource(raw), raw };
}

const lexMasked = (masked) => {
  /** @type {{ t: string, i: number, line: number }[]} */
  const tokens = [];
  let line = 1;
  let pos = 0;
  for (const m of masked.matchAll(IO_TOKEN_RE)) {
    for (let j = pos; j < m.index; j += 1) if (masked.charCodeAt(j) === 10) line += 1;
    pos = m.index + m[0].length;
    tokens.push({ t: m[0], i: m.index, line });
  }
  return tokens;
};

/**
 * Templates der maskierten Quelle: Positionen der `}`, die einen Ausdruck
 * `${…}` schließen (maskSource blendet `${` aus und lässt das `}` stehen), und
 * zu jedem öffnenden Backtick die Stelle hinter dem schließenden.
 */
function templatesOf(source, masked) {
  const closers = new Set();
  /** @type {Map<number, number>} */
  const ends = new Map();
  const n = masked.length;
  const template = (start) => {
    for (let i = start + 1; i < n;) {
      const c = source[i];
      if (c === "\\") i += 2;
      else if (c === "`") {
        ends.set(start, i + 1);
        return i + 1;
      } else if (c === "$" && source[i + 1] === "{") i = expression(i + 2);
      else i += 1;
    }
    ends.set(start, n);
    return n;
  };
  const expression = (start) => {
    let depth = 0;
    for (let i = start; i < n; i += 1) {
      const c = masked[i];
      if (c === "`") i = template(i) - 1;
      else if (c === "(" || c === "[" || c === "{") depth += 1;
      else if (c === ")" || c === "]") depth -= 1;
      else if (c === "}") {
        if (depth === 0) {
          closers.add(i);
          return i + 1;
        }
        depth -= 1;
      }
    }
    return n;
  };
  for (let i = 0; i < n; i += 1) if (masked[i] === "`") i = template(i) - 1;
  return { closers, ends };
}

/**
 * Positionen (Offset in `source`), an denen ein Browser-I/O-Global als Wert gelesen wird.
 * @param {string} source
 * @param {boolean} [tsx] `.tsx`: `<` beginnt ein JSX-Element, der Text dazwischen ist kein Code
 * @returns {number[]}
 */
export function pwaIoValueUses(source, tsx = false) {
  const { masked, raw } = maskSourceOf(source, tsx);
  const { closers, ends } = templatesOf(raw, masked);
  const toks = lexMasked(masked).filter((k) => !(k.t === "}" && closers.has(k.i)));
  const tokenAt = new Map(toks.map((k, index) => [k.i, index]));
  /** @type {number[]} */
  const uses = [];
  /** Index eines `)` → Art seiner Klammer (Parameterliste oder nicht). */
  const closed = new Map();
  /** Index eines `:` hinter `case`/`default`: danach beginnt ein Block, kein Objektliteral. */
  const colonCase = new Set();

  const txt = (k) => toks[k]?.t;
  /** Index hinter einem Template, dessen öffnender Backtick Token k ist. */
  const afterTemplate = (k) => tokenAt.get(ends.get(toks[k].i)) ?? k + 1;
  const ident = (t) => t !== undefined && IDENT_RE.test(t);
  const number = (t) => t !== undefined && t.charCodeAt(0) >= 48 && t.charCodeAt(0) <= 57;
  const memberStart = (a) => MEMBER_START.has(a) || MEMBER_MODIFIERS.has(a);
  const exprEnd = (tok) =>
    tok !== undefined &&
    ((ident(tok.t) && !NO_EXPRESSION_END.has(tok.t)) || number(tok.t) || tok.t === ")" || tok.t === "]" || tok.t === "}" || QUOTES.has(tok.t));
  const optionalMarker = (k) => txt(k + 1) === "?" && txt(k + 2) === ":" && toks[k + 1].i + 1 === toks[k + 2].i;

  /** Index des passenden Schlusszeichens; toks.length, wenn keines folgt. */
  const closerOf = (k) => {
    let depth = 0;
    for (let j = k; j < toks.length; j += 1) {
      const x = toks[j].t;
      if (OPENERS.has(x)) depth += 1;
      else if (x === ")" || x === "]" || x === "}") {
        depth -= 1;
        if (depth === 0) return x === CLOSER_OF[toks[k].t] ? j : toks.length;
      }
    }
    return toks.length;
  };
  /** Passendes `>` zu einem `<`, solange es wie ein Typargument aussieht; sonst -1. */
  const closeAngle = (k) => {
    let depth = 0;
    for (let j = k; j < toks.length; j += 1) {
      const x = toks[j].t;
      if (x === "<") depth += 1;
      else if (x === ">") {
        depth -= 1;
        if (depth === 0) return j;
      } else if (x === ";" || x === "{" || x === "}" || x === ")") return -1;
    }
    return -1;
  };
  /** Passendes `<` zu einem `>` (rückwärts); -1, wenn keines sicher ist. */
  const openAngle = (j) => {
    let depth = 0;
    for (let i = j; i >= 0; i -= 1) {
      const x = toks[i].t;
      if (x === ">") depth += 1;
      else if (x === "<") {
        depth -= 1;
        if (depth === 0) return i;
      } else if (x === ";" || x === "{" || x === "}" || x === ")") return -1;
    }
    return -1;
  };
  /** Passendes Öffnungszeichen zu einem `)`/`]` (rückwärts); -1, wenn keines sicher ist. */
  const openOf = (j) => {
    let depth = 0;
    for (let i = j; i >= 0; i -= 1) {
      const x = toks[i].t;
      if (x === ")" || x === "]") depth += 1;
      else if (x === "(" || x === "[") {
        depth -= 1;
        if (depth === 0) return i;
      } else if (x === ";" || x === "{") return -1;
    }
    return -1;
  };

  /* Typ-Überspringer: findet das Ende eines Typs ab Token k. */
  const typeOperand = (k) => {
    while (TYPE_PREFIX.has(txt(k))) k += 1;
    const x = txt(k);
    if (OPENERS.has(x)) k = closerOf(k) + 1;
    else if (x === '"' || x === "'") k += 2;
    else if (x === "`") {
      let j = k + 1;
      while (j < toks.length && txt(j) !== "`") j += 1;
      k = j + 1;
    } else if (x === "-") k += 2;
    else k += 1;
    for (;;) {
      if (txt(k) === "." && ident(txt(k + 1))) k += 2;
      else if (txt(k) === "<") {
        const e = closeAngle(k);
        if (e < 0) break;
        k = e + 1;
      } else break;
    }
    while (txt(k) === "[") k = closerOf(k) + 1;
    // `=> T` setzt einen Funktionstyp nur hinter seiner Parameterliste fort; nach `void`
    // oder einem Namen gehört der Pfeil zur Pfeilfunktion, deren Rückgabetyp wir gerade lesen.
    if (x === "(" && txt(k) === "=>") k = skipType(k + 1);
    if (txt(k) === "is") k = skipType(k + 1);
    return k;
  };
  const skipType = (k) => {
    k = typeOperand(k);
    while (txt(k) === "|" || txt(k) === "&") k = typeOperand(k + 1);
    if (txt(k) === "extends") {
      k = skipType(k + 1);
      if (txt(k) === "?") {
        k = skipType(k + 1);
        if (txt(k) === ":") k = skipType(k + 1);
      }
    }
    return k;
  };

  /* Klauseln und Typ-Deklarationen überspringen: ihre Namen sind keine Werte. */
  const skipImport = (k) => {
    if (QUOTES.has(txt(k + 1))) return k + 3;
    let j = k + 1;
    while (j < toks.length && txt(j) !== "from" && txt(j) !== ";") {
      if (txt(j - 1) === ")" && toks[j].line > toks[j - 1].line) break;
      j += 1;
    }
    return QUOTES.has(txt(j + 1)) ? j + 3 : j + 1;
  };
  const skipExport = (k) => {
    let j = k + 1;
    if (txt(j) === "type") j += 1;
    if (txt(j) === "{") return closerOf(j) + 1;
    while (j < toks.length && txt(j) !== "from" && txt(j) !== ";") j += 1;
    return QUOTES.has(txt(j + 1)) ? j + 3 : j + 1;
  };
  const skipInterface = (k) => {
    let j = k + 2;
    if (txt(j) === "<") j = closeAngle(j) + 1;
    for (;;) {
      if (txt(j) === "extends") j = skipType(j + 1);
      else if (txt(j) === ",") j = skipType(j + 1);
      else break;
    }
    return txt(j) === "{" ? closerOf(j) + 1 : j;
  };
  const typeAliasEnd = (k) => {
    let j = k + 2;
    if (txt(j) === "<") {
      const e = closeAngle(j);
      if (e < 0) return -1;
      j = e + 1;
    }
    if (txt(j) !== "=") return -1;
    j = skipType(j + 1);
    return txt(j) === ";" ? j + 1 : j;
  };

  const isPattern = (kind) => kind === "pattern" || kind === "pattern-name";

  /* Klammern einordnen. */
  const parenKind = (k, stack) => {
    const p = txt(k - 1);
    if (CONTROL_HEADS.has(p) || (p === "await" && txt(k - 2) === "for")) return "control";
    if (p === "catch") return "params";
    let j = k - 1;
    if (txt(j) === ">") {
      const o = openAngle(j);
      j = o < 0 ? -1 : o - 1;
    }
    // `function (` steht schon direkt davor; sonst Name und davor `function` (`function* f(`)
    // oder Member-Position in Klasse/Objektliteral (`onOpen(ws) {`).
    let head = txt(j) === "function";
    const frame = stack[stack.length - 1];
    if (!head && (ident(txt(j)) || txt(j) === "]")) {
      // berechneter Name `[Symbol.iterator](…) {`: Member-Position vor der Klammer
      let a = txt(txt(j) === "]" ? openOf(j) - 1 : j - 1);
      if (a === "*") a = txt(j - 2);
      head = a === "function" || (frame?.kind === "class" || frame?.kind === "object") && memberStart(a);
    }
    if (head) return "params";
    const e = closerOf(k);
    if (txt(e + 1) === "=>") return "params";
    if (txt(e + 1) === ":" && txt(skipType(e + 2)) === "=>") return "params";
    return ident(p) || number(p) || p === ")" || p === "]" || p === ">" || QUOTES.has(p) ? "call" : "group";
  };
  const braceKind = (k, stack, state) => {
    const p = txt(k - 1);
    if (state.classDepth === stack.length) {
      state.classDepth = -1;
      state.heritage = false;
      return "class";
    }
    if (state.enumDepth === stack.length) {
      state.enumDepth = -1;
      return "enum";
    }
    if (p === undefined || p === "=>" || p === ")" || p === "else" || p === "try" || p === "finally" || p === "do") return "block";
    if (p === ":" && colonCase.has(k - 1)) return "block";
    if (DECL_VARS.has(p) || p === "using") return stack[stack.length - 1].varDecl ? "pattern-name" : "pattern";
    const frame = stack[stack.length - 1];
    if (isPattern(frame.kind) && PATTERN_STARTS.includes(p)) return "pattern";
    if (frame.kind === "params" && (p === "(" || p === ",")) return "pattern-name";
    if (p === "return") return "object";
    if (ident(p) || number(p) || p === "]" || p === "}" || p === ";" || p === "{") return "block";
    return "object";
  };
  const bracketKind = (k, stack) => {
    const p = txt(k - 1);
    const frame = stack[stack.length - 1];
    if (frame.kind === "class" && memberStart(p)) return "class"; // Index-Signatur
    if (DECL_VARS.has(p)) return frame.varDecl ? "pattern-name" : "pattern";
    if (isPattern(frame.kind) && PATTERN_STARTS.includes(p)) return "pattern";
    if (frame.kind === "params" && (p === "(" || p === ",")) return "pattern-name";
    return "array";
  };
  /** `name?: T` oder `name: T` in Parameterliste, Klasse oder Variablen-Deklaration; `): T` nach Parameterliste. */
  const colonStartsType = (k, stack) => {
    const P = toks[k - 1];
    if (P === undefined) return false;
    if (P.t === ")") return closed.get(k - 1) === "params";
    // `({ a }: T)`, `const [a]: T`: Annotation hinter dem Destrukturierungsmuster, das der Name ist;
    // `[key: string]: T`: Index-Signatur
    if (P.t === "}" || P.t === "]") return closed.get(k - 1) === "pattern-name" || closed.get(k - 1) === "class-index";
    const frame = stack[stack.length - 1];
    const declaration = frame.kind === "params" || frame.kind === "class" || frame.varDecl;
    if (P.t === "?") return optionalMarker(k - 2) && declaration;
    if (!(ident(P.t) || number(P.t) || QUOTES.has(P.t))) return false;
    if (toks[k - 2]?.t === "?") return false;
    return declaration;
  };

  /* JSX (.tsx): Element, Attribute, Kinder; Text ist kein Code, Ausdrücke in `{…}` schon.
     `</` und `/>` stehen in der maskierten Quelle auf Leerzeichen — die zwei Hilfen
     lesen deshalb die Originalquelle. */
  const method = (open) => {
    const after = txt(closerOf(open) + 1);
    if (after === "{") return true;
    if (after === ":") {
      const end = skipType(closerOf(open) + 2);
      return txt(end) === "{" || txt(end) === ";";
    }
    return false;
  };
  const tagEnd = (j) => {
    while (j < toks.length && txt(j) !== ">") j += 1;
    return j + 1;
  };
  /** Schließt das `>` an Token k ein selbstschließendes Element (`/>`)? */
  const selfClosing = (k) => {
    let i = toks[k].i - 1;
    while (i >= 0 && (source[i] === " " || source[i] === "\t")) i -= 1;
    return source[i] === "/";
  };
  const closesTag = (k) => source[toks[k].i + 1] === "/";
  const jsx = (k) => {
    let j = k + 1;
    if (txt(j) === ">") return jsxChildren(j + 1);
    if (txt(j) === "/") return tagEnd(j);
    j += 1;
    while (txt(j) === "." || txt(j) === ":") j += 2;
    for (;;) {
      const x = txt(j);
      if (x === undefined) return j;
      if (x === "/" && txt(j + 1) === ">") return j + 2;
      if (x === ">") return selfClosing(j) ? j + 1 : jsxChildren(j + 1);
      if (x === "{") {
        j = container(j);
        continue;
      }
      if (x === "=") {
        // Wert: Ausdruck `{…}`, Element oder Zeichenkette (in der maskierten Quelle zwei Anführungszeichen)
        if (txt(j + 1) === "{") {
          j = container(j + 1);
          continue;
        }
        if (txt(j + 1) === "<") {
          j = jsx(j + 1);
          continue;
        }
        if (txt(j + 1) === "`") {
          j = afterTemplate(j + 1);
          continue;
        }
        j += QUOTES.has(txt(j + 1)) ? 3 : 2;
        continue;
      }
      j += 1;
    }
  };
  const jsxChildren = (j) => {
    while (j < toks.length) {
      const x = txt(j);
      if (x === "{") {
        j = container(j);
        continue;
      }
      if (x === "<") {
        if (txt(j + 1) === "/" || closesTag(j)) return tagEnd(j);
        j = jsx(j);
        continue;
      }
      j += 1;
    }
    return j;
  };
  const container = (k) => {
    const e = closerOf(k);
    walk(k + 1, e, [{ ch: "{", kind: "jsx", varDecl: false }]);
    return e + 1;
  };

  /** Schlüssel, deklarierter Name, Eigenschaft eines anderen Objekts: kein Wert. */
  const isValueUse = (k, stack) => {
    const p = txt(k - 1);
    const n = txt(k + 1);
    if (p === "." || p === "?.") {
      let j = k - 2;
      while (txt(j) === "!" || txt(j) === "?") j -= 1;
      return PWA_GLOBAL_OBJECTS.has(txt(j));
    }
    if (DECL_NAME_HEADS.has(p)) return false;
    if (n === "=>") return false;
    // Ternär (`c ? fetch : g`) und `case fetch:` sind Werte; sonst Schlüssel, Label, Parameter- oder Property-Name
    if (n === ":" || optionalMarker(k)) return p === "?" || p === "case";
    const frame = stack[stack.length - 1];
    if (frame.kind === "class" && memberStart(p)) return false;
    if (frame.kind === "enum" && (p === "{" || p === ",")) return false;
    if (frame.kind === "object" && memberStart(p) && n === "(" && method(k + 1)) return false;
    if (frame.kind === "params" && (p === "(" || p === "," || p === "...") && [",", ")", "=", ":"].includes(n)) return false;
    if (isPattern(frame.kind) && PATTERN_STARTS.includes(p) && PATTERN_ENDS.includes(n)) return false;
    if (frame.varDecl && (DECL_VARS.has(p) || p === ",") && ["=", ":", ";", "of", "in"].includes(n)) return false;
    return true;
  };

  function walk(from, to, stack) {
    /** Klammer-Tiefe, in der der Körper einer angefangenen Klasse oder Enumeration aufgeht. */
    const state = { classDepth: -1, enumDepth: -1, heritage: false };
    let k = from;
    while (k < to && k < toks.length) {
      const t = toks[k].t;
      const prev = k > 0 ? toks[k - 1] : undefined;
      const frame = stack[stack.length - 1];

      if (tsx && t === "<" && (txt(k + 1) === "/" || closesTag(k))) {
        k = tagEnd(k);
        continue;
      }
      if (tsx && t === "<" && !(prev && (ident(prev.t) || number(prev.t) || QUOTES.has(prev.t) || prev.t === ")" || prev.t === "]"))) {
        k = jsx(k);
        continue;
      }
      if (t === "import" && txt(k + 1) !== "(" && txt(k + 1) !== ".") {
        k = skipImport(k);
        continue;
      }
      if (t === "export" && (["{", "*"].includes(txt(k + 1)) || (txt(k + 1) === "type" && ["{", "*"].includes(txt(k + 2))))) {
        k = skipExport(k);
        continue;
      }
      if (t === "interface" && ident(txt(k + 1))) {
        k = skipInterface(k);
        continue;
      }
      if (t === "enum" && ident(txt(k + 1))) state.enumDepth = stack.length;
      if (t === "type" && ident(txt(k + 1))) {
        const end = typeAliasEnd(k);
        if (end >= 0) {
          k = end;
          continue;
        }
      }
      if ((t === "as" || t === "satisfies") && exprEnd(prev)) {
        k = skipType(k + 1);
        continue;
      }
      if (t === "class" && (["{", "extends", "implements"].includes(txt(k + 1)) || ident(txt(k + 1)))) state.classDepth = stack.length;
      if (state.classDepth === stack.length && (t === "extends" || t === "implements")) state.heritage = true;
      // Erbe einer Klasse ist Typposition: class X extends Base<T> implements A, B
      if (state.classDepth === stack.length && (t === "extends" || t === "implements" || (t === "," && state.heritage))) {
        k = skipType(k + 1);
        continue;
      }
      if (t === "<" && prev && ident(prev.t) && (state.classDepth === stack.length || txt(closeAngle(k) + 1) === "(")) {
        // Typargumente im Klassenkopf (class X<T>) oder eines Aufrufs (foo<T>(…))
        const e = closeAngle(k);
        if (e >= 0) {
          k = e + 1;
          continue;
        }
      }
      if (!tsx && t === "<" && !exprEnd(prev) && ident(txt(k + 1))) {
        // nur .ts: Typparameter einer Pfeilfunktion (<T>(…) => …) oder alte Typbehauptung (<T>wert);
        // in .tsx beginnt `<` an dieser Stelle immer ein JSX-Element
        const e = closeAngle(k);
        const after = txt(e + 1);
        if (e >= 0 && (IDENT_RE.test(after ?? "") || number(after) || QUOTES.has(after) || ["(", "{", "[", "!", "-", "+", "..."].includes(after))) {
          k = e + 1;
          continue;
        }
      }
      if (t === ")" || t === "]" || t === "}") {
        if (stack.length > 1) {
          if ((t === ")" && frame.ch === "(") || (t !== ")" && isPattern(frame.kind))) closed.set(k, frame.kind);
          if (t === "]" && frame.kind === "class") closed.set(k, "class-index");
          stack.pop();
          if (state.classDepth > stack.length) state.classDepth = -1;
          if (state.enumDepth > stack.length) state.enumDepth = -1;
        }
        k += 1;
        continue;
      }
      if (OPENERS.has(t)) {
        const kind = t === "(" ? parenKind(k, stack) : t === "[" ? bracketKind(k, stack) : braceKind(k, stack, state);
        stack.push({ ch: t, kind, varDecl: false });
        k += 1;
        continue;
      }
      if (t === ":") {
        const isCase = txt(k - 1) === "default" || txt(k - 2) === "case";
        if (isCase) colonCase.add(k);
        k = isCase || !colonStartsType(k, stack) ? k + 1 : skipType(k + 1);
        continue;
      }
      // Anweisung im selben Rahmen: Variablen-Deklaration bis `;` oder zum nächsten Kopf
      if (frame) {
        const head = prev === undefined || STATEMENT_BEFORE.includes(prev.t) || prev.line < toks[k].line;
        if (t === ";") frame.varDecl = false;
        else if (head && STATEMENT_HEADS.has(t)) frame.varDecl = DECL_VARS.has(t);
      }
      if (PWA_IO_SET.has(t) && isValueUse(k, stack)) uses.push(toks[k].i);
      k += 1;
    }
  }

  walk(0, toks.length, [{ ch: null, kind: "block", varDecl: false }]);
  return [...new Set(uses)];
}

function pwaLayerHasIo(source, tsx = false) {
  return pwaIoValueUses(source, tsx).length > 0;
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

  // N20 (T112.115): hubctl ist presentation — Features nur über index.ts, composition/ nur in cli.ts
  {
    const entries = [];
    for (const p of tree.paths) {
      if (!p.startsWith("apps/hubctl/src/") || !SOURCE_EXT.test(p) || D_TS.test(p)) continue;
      const dir = posix.dirname(p);
      const bad = scanImports(tree.text(p)).some((i) => {
        if (!i.spec.startsWith(".")) return false;
        const target = posix.normalize(posix.join(dir, i.spec.replace(/\\/g, "/")));
        const feat = target.match(/^apps\/hub\/src\/features\/[^/]+\/(.+)$/);
        if (feat) return !/^index(\.ts)?$/.test(feat[1]);
        if (/^apps\/hub\/src\/composition(\/|$)/.test(target)) return p !== "apps/hubctl/src/cli.ts";
        return false;
      });
      if (bad) entries.push(p);
    }
    metrics.N20 = { id: "N20", value: entries.length, entries };
  }

  // N21, N22, N24 (T112.148): Fundstellen des TypeScript-Scanners, je Regel eine Messgröße.
  {
    const found = applicationFindings(tree);
    const of = (rules) => found.filter((h) => rules.includes(h.split(" ")[1]));
    const short = (h) => h.split(" ").slice(0, 4).join(" ");
    const env = [...new Set(of(RULES_OF.N21).map((h) => h.split(" ")[0]))];
    metrics.N21 = {
      id: "N21",
      value: env.length,
      hub: env.filter((p) => p.startsWith("apps/hub/")).length,
      pwa: env.filter((p) => p.startsWith("apps/pwa/")).length,
      entries: env,
    };
    const state = of(RULES_OF.N22).filter((h) => h.startsWith("apps/hub/src/features/") && h.includes("/presentation/")).map(short);
    metrics.N22 = { id: "N22", value: state.length, entries: state };
    const casts = of(RULES_OF.N24).map(short);
    metrics.N24 = { id: "N24", value: casts.length, entries: casts };
  }

  // N23, N25 (T112.148): Bestände mit Höchstwert; N25 zählt je Feature, damit der Status ohne Riesenliste liest. N26: das globale fetch als Wert, je Funktion.
  {
    const held = heldFindings(tree);
    const io = held.io.map((e) => e.replaceAll("\t", " "));
    metrics.N23 = { id: "N23", value: io.length, entries: io };
    const perFeature = new Map();
    for (const call of held.client) {
      const feature = call.split("\t")[0].split("/")[4];
      perFeature.set(feature, (perFeature.get(feature) ?? 0) + 1);
    }
    // Eintrag je Feature mit Pfad, damit `--scope pwa/<f>` ihn findet.
    const entries = [...perFeature]
      .sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))
      .map(([f, n]) => ({ path: `${PWA_FEATURES}/${f}/presentation`, count: n }));
    metrics.N25 = { id: "N25", value: held.client.length, entries };
    const fetches = held.fetch.map((e) => e.replaceAll("\t", " "));
    metrics.N26 = { id: "N26", value: fetches.length, entries: fetches };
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
  if (ziel && typeof ziel === "object" && "max" in ziel) return typeof metric.value === "number" && metric.value <= ziel.max;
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
    // N25: der Höchstwert gilt für die ganze PWA; der Scope zeigt den Anteil eines Features daran.
    if (scope && id === "N25") {
      const part = entries.reduce((a, e) => a + (e.count ?? 0), 0);
      return part <= TARGETS.N25.max ? [] : [`N25@${scope}: Ist=${part} Ziel=${formatZiel(id)}`];
    }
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
  if (z && typeof z === "object" && "max" in z) return `sinkt nie (höchstens ${z.max})`;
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
  if (out.mode === "metric" && out.metric && !Object.hasOwn(TARGETS, out.metric)) {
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
      else if (e.path) console.log(`      - ${e.path}${e.lines != null ? ` (${e.lines})` : e.count != null ? ` (${e.count})` : ""}${e.base ? ` extends ${e.base}` : ""}`);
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
      ...standDerivationProblems(current),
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
    base = baseTree ?? readRevision(root, args.ref);
  } catch (err) {
    console.error(`${NAME}: Basis ${args.ref} nicht lesbar: ${err instanceof Error ? err.message : err}`);
    return 2;
  }
  const problems = [
    ...ratchetProblems(metrics, measure(base, { n10: n10Snapshot })),
    ...applicationProblems(current, base),
    ...standDerivationProblems(current),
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
