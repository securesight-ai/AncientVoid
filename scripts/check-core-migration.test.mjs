/**
 * EPIC-P106 T106.1 — `check:core-migration` (Epic §3.2): Import-Scanner, die sechs Regeln
 * je Modul, Obergrenzen und Inventar, jeder Modus der CLI. Je Regel und Modus gibt es einen
 * Fixture-Verstoß, der rot wird, und den reparierten Stand, der grün ist.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CORE_LINES_SLACK,
  buildInventory,
  defaultProblems,
  edgeProblems,
  finalProblems,
  importsCore,
  maskSource,
  movedProblems,
  parseArgs,
  parseInventory,
  ratchetProblems,
  readRevision,
  readWorkTree,
  routeDepsFields,
  scanImports,
  statusOf,
  survey,
  treeOf,
  withoutImports,
} from "./check-core-migration.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const SCRIPT = join(REPO, "scripts", "check-core-migration.mjs");
const SHA = "f".repeat(40);

/** Testdatei mit `expects` Prüfungen in einem `it`; der Import zeigt auf `spec`. */
const testFile = (name, spec, expects = 2) =>
  `import { describe, it, expect } from "vitest";\nimport { svc } from "${spec}";\n\ndescribe("${name}", () => {\n  it("arbeitet", () => {\n    expect(svc).toBe(1);\n${"    expect(svc).not.toBe(2);\n".repeat(expects - 1)}  });\n});\n`;
/** Obendrauf ein dynamischer Import: der Codemod schreibt auch seinen Spezifizierer um. */
const withDynamic = (text, spec) => `${text}const { dyn } = await import("${spec}");\nit("dynamisch", () => {\n  expect(dyn).toBe(1);\n});\n`;

/** Ausgangsstand: fleet braucht identity, platform liegt daneben, die Routen importieren core mehrzeilig. */
const FLEET_TESTS = {
  "packages/core/test/modules/fleet/fleet.test.ts": testFile("fleet", "../../src/modules/fleet/index.ts", 3),
  "packages/core/test/fleet.test.ts": withDynamic(testFile("fleet-einzeln", "./modules/fleet/index.ts"), "../src/modules/fleet/dyn.ts"),
  "apps/hub/test/modules/fleet/routes.test.ts": testFile("fleet-routen", "../../../src/modules/fleet/index.ts"),
};
const START = {
  "packages/core/src/index.ts": 'export * from "./modules/fleet/index.ts";\nexport * from "./modules/identity/index.ts";\n',
  "packages/core/src/modules/fleet/index.ts": 'import { id } from "../identity/index.ts";\nexport const fleet = id;\n',
  "packages/core/src/modules/identity/index.ts": "export const id = 1;\n",
  "packages/core/src/platform/db.ts": "export const db = 1;\nexport const close = () => {};\n",
  "apps/hub/src/features/fleet/presentation/fleet.routes.ts": 'import {\n  fleet,\n} from "@ancientvoid/core";\nexport const routes = fleet;\n',
  "apps/hub/src/features/identity/presentation/identity.routes.ts": "export const routes = 1;\n",
  ...FLEET_TESTS,
  "packages/core/test/identity.test.ts": testFile("identity", "../src/modules/identity/index.ts"),
  "packages/core/test/platform/db.test.ts": testFile("db", "../../src/platform/db.ts"),
};
/** fleet umgezogen: Quelle und Testpfade weg, vier Schichten, Bindung, Tests nur mit anderen Importen. */
const MOVED = {
  "packages/core/src/index.ts": START["packages/core/src/index.ts"],
  "packages/core/src/modules/identity/index.ts": START["packages/core/src/modules/identity/index.ts"],
  "packages/core/src/platform/db.ts": START["packages/core/src/platform/db.ts"],
  "apps/hub/src/features/identity/presentation/identity.routes.ts": "export const routes = 1;\n",
  "packages/core/test/identity.test.ts": START["packages/core/test/identity.test.ts"],
  "packages/core/test/platform/db.test.ts": START["packages/core/test/platform/db.test.ts"],
  "apps/hub/src/features/fleet/domain/rule.ts": "export const rule = 1;\n",
  "apps/hub/src/features/fleet/infrastructure/fleet.ts": 'import { rule } from "../domain/rule.ts";\nexport const fleet = rule;\n',
  "apps/hub/src/features/fleet/presentation/fleet.routes.ts": 'import { fleet } from "../infrastructure/fleet.ts";\nexport const routes = fleet;\n',
  "apps/hub/src/features/fleet/index.ts": 'export { fleet } from "./infrastructure/fleet.ts";\n',
  "apps/hub/src/features/fleet/config.ts": "export const config = {};\n",
  "apps/hub/src/composition/fleet.ts": 'import { fleet } from "../features/fleet/index.ts";\nexport const wireFleet = () => fleet;\n',
  "apps/hub/test/features/fleet/fleet.test.ts": testFile("fleet", "../../src/features/fleet/index.ts", 3),
  "apps/hub/test/features/fleet/fleet-einzeln.test.ts": withDynamic(
    testFile("fleet-einzeln", "../../src/features/fleet/index.ts"),
    "../src/features/fleet/infrastructure/fleet.ts",
  ),
  "apps/hub/test/features/fleet/routes.test.ts": testFile("fleet-routen", "../../src/features/fleet/index.ts"),
};
/** Ein Stand plus Änderungen; `undefined` entfernt eine Datei. */
const withChanges = (files, changes) =>
  Object.fromEntries([...Object.entries(files).filter(([p]) => !(p in changes)), ...Object.entries(changes).filter(([, c]) => c !== undefined)]);

const inventoryOf = (files) => parseInventory(buildInventory(treeOf(files), SHA));
const INVENTORY = inventoryOf(START);

/* ------------------------------------------------------------------ Importe lesen */

describe("scanImports — was ein Import ist und was nicht", () => {
  const cases = [
    { name: "statisch, mehrzeilig, Typ-Import, Unterpfad", text: 'import type {\n  A,\n  Priorität,\n} from "@ancientvoid/core/platform/x.ts";\nexport * as ns from "m";\n', expected: ["@ancientvoid/core/platform/x.ts", "m"] },
    { name: "nackter Import und dynamischer Import", text: 'import "polyfill";\nconst m = await import(\n  "../x.ts",\n);\n', expected: ["polyfill", "../x.ts"] },
    { name: "Importtext in einem Template ist keiner (fabric)", text: 'const s = `import { value } from "../src/index.mjs";\\n` + "x";\nimport real from "./a.ts";\n', expected: ["./a.ts"] },
    { name: "auskommentierte Importe sind keine", text: '/*\nimport old from "./old.ts";\n*/\n// import alt from "./alt.ts";\nimport real from "./a.ts";\n', expected: ["./a.ts"] },
    { name: "Anführungszeichen im RegExp stören nicht", text: 'const q = /["\']/;\nconst c = /\\/\\*+/;\nconst r = s.replace(/"/g, "");\nimport a from "x";\n', expected: ["x"] },
    { name: "Division nach ++ ist kein RegExp", text: "let i = 0;\ni++ / 2;\nimport a from \"x\";\n", expected: ["x"] },
    { name: "verschachtelte Templates", text: 'const s = `a${b("`")}c`;\nconst t = `x${ { a: "b" }.a }y`;\nimport f from "v";\n', expected: ["v"] },
    { name: "from als Methode, import.meta, Zeichenkette", text: 'const a = x.from("../y");\nconst b = Array.from("z");\nconst u = import.meta.url;\nconst s = \'import "k"\';\n', expected: [] },
    { name: "minifiziert und ohne Semikolons", text: 'const a=1;import{b}from"m";const c=2;import("d");export const e = 1\nimport g from "h"\n', expected: ["m", "d", "h"] },
    { name: "Typ-Ebene: typeof import und import()", text: 'type A = typeof import("./tiles.ts").Tile;\ntype B = import("./other.ts").T;\n', expected: ["./tiles.ts", "./other.ts"] },
  ];
  it.each(cases)("$name", ({ text, expected }) => {
    expect(scanImports(text).map((i) => i.spec)).toEqual(expected);
  });

  it("die Spanne einer Anweisung beginnt beim Schlüsselwort, nicht am export davor", () => {
    const text = 'export { a }\nimport b from "x";\n';
    expect(scanImports(text)).toEqual([{ spec: "x", start: 13, end: 30, dynamic: false }]);
  });

  it("maskSource behält Länge und Zeilenenden und räumt Kommentar und Zeichenkette leer", () => {
    const text = 'const s = "x"; /* a\nb */ const t = 1; // c\nconst u = `d${e}f`;\n';
    const masked = maskSource(text);
    expect(masked).toHaveLength(text.length);
    expect(masked.match(/\n/g)).toHaveLength(text.match(/\n/g).length);
    const visible = (s) => s.replace(/ /g, "·").replace(/\n/g, "⏎");
    expect(visible(text)).toBe('const·s·=·"x";·/*·a⏎b·*/·const·t·=·1;·//·c⏎const·u·=·`d${e}f`;⏎');
    expect(visible(masked)).toBe('const·s·=·"·";·····⏎·····const·t·=·1;·····⏎const·u·=·`···e}·`;⏎');
  });

  it("importsCore erkennt den Import, nicht die Erwähnung", () => {
    expect(importsCore('import x from "@ancientvoid/core";\n')).toBe(true);
    expect(importsCore('import { a } from "@ancientvoid/core/modules/fleet/index.ts";\n')).toBe(true);
    expect(importsCore(" * `@ancientvoid/core`'s isProjectPathAllowed\n")).toBe(false);
    expect(importsCore('import { a } from "@ancientvoid/corex";\n')).toBe(false);
  });
});

describe("scanImports gegen den TypeScript-Parser", () => {
  /** Was der Parser sieht: Spezifizierer und Spanne, statisch bis hinter das `;`. */
  const parsed = (text, file) => {
    const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : /\.(?:ts|mts|cts)$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    /** @type {string[]} */
    const out = [];
    const visit = (node) => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        out.push(`${node.moduleSpecifier.text}@${node.getStart(sf)}-${node.getEnd()}`);
      } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
        out.push(`${node.argument.literal.text}@${node.argument.literal.getStart(sf)}-${node.argument.literal.getEnd()}dyn`);
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        out.push(`${node.arguments[0].text}@${node.arguments[0].getStart(sf)}-${node.arguments[0].getEnd()}dyn`);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return out.join("\n");
  };

  // Ein Fall je Bereich: die Prüfung ist Parser-Arbeit über tausende Dateien, und jeder Bereich
  // bekommt sein eigenes Zeitbudget, statt dass ein Fall den ganzen Arbeitsbaum tragen muss.
  const areas = ["apps/hub", "apps/pwa", "packages", "scripts", "e2e"];
  const areaOf = (p) => areas.find((a) => p.startsWith(`${a}/`)) ?? "übrige";
  const filesByArea = new Map();
  beforeAll(() => {
    const tree = readWorkTree(REPO);
    for (const p of tree.paths) {
      if (!/\.[cm]?[jt]sx?$/.test(p)) continue;
      const area = areaOf(p);
      if (!filesByArea.has(area)) filesByArea.set(area, []);
      filesByArea.get(area).push([p, tree.text(p)]);
    }
  });

  // BUG-0441: Parser-Arbeit über tausende Dateien — die Frist ist ein Wächter gegen Hängen, keine Leistungszusage.
  it.each([...areas, "übrige"])("über jede Quelldatei unter %s: dieselben Spezifizierer und Spannen wie der Parser", { timeout: 60_000 }, (area) => {
    const files = filesByArea.get(area) ?? [];
    if (area === "apps/hub") expect(files.length).toBeGreaterThan(1000);
    const different = [];
    for (const [p, text] of files) {
      const scanned = scanImports(text)
        .map((i) => (i.dynamic ? `${i.spec}@${i.start}-${i.end}dyn` : `${i.spec}@${i.start}-${i.end + (/^[ \t]*;/.exec(text.slice(i.end))?.[0].length ?? 0)}`))
        .join("\n");
      if (scanned !== parsed(text, p)) different.push(p);
    }
    expect(different).toEqual([]);
  });
});

describe("ohne Importzeilen (Regel 6 vergleicht so)", () => {
  const before = withDynamic(testFile("a", "../../src/modules/fleet/index.ts", 3), "../src/modules/fleet/dyn.ts");
  const codemod = withDynamic(testFile("a", "../../../src/features/fleet/index.ts", 3), "../features/fleet/infrastructure/fleet.ts");

  it("nur umgeschriebene Spezifizierer: gleich", () => {
    expect(withoutImports(codemod)).toBe(withoutImports(before));
  });
  it("CRLF gegen LF: gleich", () => {
    expect(withoutImports(codemod.replace(/\n/g, "\r\n"))).toBe(withoutImports(before));
  });
  it("eine geänderte Prüfzeile ist nicht gleich", () => {
    expect(withoutImports(codemod.replace("toBe(1)", "toBe(2)"))).not.toBe(withoutImports(before));
  });
  it("eine geänderte Importzeile ist gleich, eine Zeile Code neben dem Import nicht", () => {
    expect(withoutImports('import x from "a";\nconst t = 1;\n')).toBe(withoutImports('import {\n  y,\n} from "./a.ts";\nconst t = 1;\n'));
    expect(withoutImports('import x from "a"; const t = 1;\n')).not.toBe(withoutImports('import x from "a"; const t = 2;\n'));
  });
});

/* ------------------------------------------------------------------ Inventar und Messung */

describe("--freeze: Inventar nach den Zählregeln", () => {
  it("Zeilen, Testdateien, Tests, Prüfungen, Abdrücke und Obergrenzen", () => {
    expect(INVENTORY).toMatchObject({
      frozenAt: SHA,
      limits: { coreLines: 11, modules: 2, edges: 1, featureFilesImportingCore: 1 },
      testChanges: [],
      modules: [
        { module: "fleet", feature: "fleet", lines: 3, testFiles: 3, tests: 4, expects: 8 },
        { module: "identity", feature: "identity", lines: 2, testFiles: 1, tests: 1, expects: 2 },
        { module: "platform", feature: null, lines: 3, testFiles: 1, tests: 1, expects: 2 },
      ],
    });
    expect(Object.keys(INVENTORY.modules[0].originalTests)).toEqual([
      "apps/hub/test/modules/fleet/routes.test.ts",
      "packages/core/test/fleet.test.ts",
      "packages/core/test/modules/fleet/fleet.test.ts",
    ]);
  });

  it("ein Verstoß gegen die Lesbarkeit des Inventars ist ein Fehler, kein stilles Grün", () => {
    const broken = (change) => {
      const copy = JSON.parse(JSON.stringify(INVENTORY));
      change(copy);
      return JSON.stringify(copy);
    };
    expect(() => parseInventory("kein json")).toThrow("kein gültiges JSON");
    expect(() => parseInventory(broken((i) => (i.limits.edges = -1)))).toThrow("limits.edges");
    expect(() => parseInventory(broken((i) => (i.testChanges = ["packages/core/test/nie-da.test.ts"])))).toThrow("keine eingefrorene Testdatei");
    expect(() => parseInventory(broken((i) => (i.modules[0].originalTests["a.test.ts"] = "kurz")))).toThrow("kein Abdruck");
    expect(() => parseInventory(broken((i) => i.modules.push(i.modules[0])))).toThrow("steht doppelt");
    expect(() => parseInventory(broken((i) => (i.testChanges = ["packages/core/test/fleet.test.ts"])))).not.toThrow();
  });
});

describe("parseArgs", () => {
  it("je Aufruf genau ein Modus, --root überall", () => {
    expect(parseArgs([])).toMatchObject({ mode: "default" });
    expect(parseArgs(["--moved", "fleet"])).toMatchObject({ mode: "moved", value: "fleet" });
    expect(parseArgs(["--edges", "sessions", "--root", "/r"])).toMatchObject({ mode: "edges", value: "sessions", root: "/r" });
    expect(parseArgs(["--status"])).toMatchObject({ mode: "status" });
    expect(parseArgs(["--final", "--root", "/r"]).root).toBe("/r");
    expect(parseArgs(["--freeze", "e8b31316"])).toMatchObject({ mode: "freeze", value: "e8b31316" });
  });
  it("unbekanntes Argument und fehlender Wert: Fehler mit Aufruf", () => {
    expect(() => parseArgs(["--quatsch"])).toThrow("unbekanntes Argument: --quatsch");
    expect(() => parseArgs(["--moved"])).toThrow("braucht ein Argument");
    expect(() => parseArgs(["--moved", "--status"])).toThrow("braucht ein Argument");
  });
});

/* ------------------------------------------------------------------ Regeln 1–6 */

describe("movedProblems — die sechs Regeln je Modul", () => {
  it("fleet ist umgezogen: keine Befunde; identity und platform bleiben in core", () => {
    expect(movedProblems(treeOf(MOVED), INVENTORY, "fleet")).toEqual([]);
    expect(() => movedProblems(treeOf(MOVED), INVENTORY, "nie-da")).toThrow("kein Modul des Inventars");
  });

  it("Regel 1 — Quelle oder Testpfad noch da", () => {
    const source = movedProblems(treeOf(START), INVENTORY, "fleet");
    expect(source.filter((p) => p.startsWith("Regel 1")).length).toBe(4);
    expect(source.join("\n")).toContain("Regel 1 — packages/core/src/modules/fleet/ enthält noch Dateien, z. B. packages/core/src/modules/fleet/index.ts");
    const left = withChanges(MOVED, { "packages/core/test/fleet.test.ts": FLEET_TESTS["packages/core/test/fleet.test.ts"] });
    expect(movedProblems(treeOf(left), INVENTORY, "fleet")).toEqual([
      "Regel 1 — packages/core/test/fleet.test.ts enthält noch Dateien, z. B. packages/core/test/fleet.test.ts",
    ]);
  });

  it("Regel 2 — nur die vier Schichten, dazu index.ts und config.ts", () => {
    const stray = withChanges(MOVED, { "apps/hub/src/features/fleet/fleet-helfer.ts": "export const h = 1;\n" });
    expect(movedProblems(treeOf(stray), INVENTORY, "fleet")).toEqual(["Regel 2 — außerhalb der vier Schichten: apps/hub/src/features/fleet/fleet-helfer.ts"]);
  });

  it("Regel 3 — kein Import von core, keine Erwähnung von RouteDeps; ein Kommentar dazu ist erlaubt", () => {
    const core = withChanges(MOVED, {
      "apps/hub/src/features/fleet/presentation/routes.ts": 'import {\n  fleet,\n} from "@ancientvoid/core";\nexport const r = fleet;\n',
    });
    expect(movedProblems(treeOf(core), INVENTORY, "fleet")).toEqual(["Regel 3 — importiert @ancientvoid/core: apps/hub/src/features/fleet/presentation/routes.ts"]);
    const locator = withChanges(MOVED, {
      "apps/hub/src/features/fleet/presentation/routes.ts": "export type D = RouteDeps;\n",
    });
    expect(movedProblems(treeOf(locator), INVENTORY, "fleet")).toEqual(["Regel 3 — nennt RouteDeps: apps/hub/src/features/fleet/presentation/routes.ts"]);
    const comment = withChanges(MOVED, {
      "apps/hub/src/features/fleet/presentation/routes.ts": '// statt import { fleet } from "@ancientvoid/core"\nexport const r = 1;\n',
    });
    expect(movedProblems(treeOf(comment), INVENTORY, "fleet")).toEqual([]);
  });

  it("Regel 4 — composition/<f>.ts fehlt", () => {
    const noBinding = withChanges(MOVED, { "apps/hub/src/composition/fleet.ts": undefined });
    expect(movedProblems(treeOf(noBinding), INVENTORY, "fleet")).toEqual(["Regel 4 — apps/hub/src/composition/fleet.ts fehlt"]);
  });

  it("Regel 5 — zu wenige Testdateien, Tests oder Prüfungen unter test/features/<f>", () => {
    const fewer = withChanges(MOVED, {
      "apps/hub/test/features/fleet/fleet.test.ts": testFile("fleet", "../../src/features/fleet/index.ts", 1),
    });
    expect(movedProblems(treeOf(fewer), INVENTORY, "fleet").filter((p) => p.startsWith("Regel 5"))).toEqual([
      "Regel 5 — unter apps/hub/test/features/fleet/: Prüfungen 6 < 8",
    ]);
  });

  it("Regel 6 — jede eingefrorene Testdatei liegt unverändert vor; Ausnahme nur per testChanges", () => {
    const changed = withChanges(MOVED, {
      "apps/hub/test/features/fleet/routes.test.ts": FLEET_TESTS["apps/hub/test/modules/fleet/routes.test.ts"].replace("toBe(1)", "toBe(0)"),
    });
    expect(movedProblems(treeOf(changed), INVENTORY, "fleet")).toEqual([
      "Regel 6 — keine Datei unter apps/hub/test/features/fleet/ entspricht apps/hub/test/modules/fleet/routes.test.ts",
    ]);
    const freed = { ...INVENTORY, testChanges: ["apps/hub/test/modules/fleet/routes.test.ts"] };
    expect(movedProblems(treeOf(changed), freed, "fleet")).toEqual([]);
  });

  it("Regel 6 — Testdatei direkt unter packages/core/test/modules/<m> zählt mit und ist geschützt", () => {
    const frozen = { ...START, "packages/core/test/modules/fleet.test.ts": testFile("flach", "../../src/modules/fleet/index.ts") };
    const inv = inventoryOf(frozen);
    expect(Object.keys(inv.modules.find((m) => m.module === "fleet").originalTests)).toContain("packages/core/test/modules/fleet.test.ts");
    const moved = { ...MOVED, "apps/hub/test/features/fleet/flach.test.ts": testFile("flach", "../../src/features/fleet/index.ts") };
    expect(movedProblems(treeOf(moved), inv, "fleet")).toEqual([]);
    const geaendert = { ...moved, "apps/hub/test/features/fleet/flach.test.ts": testFile("flach", "../../src/features/fleet/index.ts").replace("toBe(1)", "toBe(0)") };
    expect(movedProblems(treeOf(geaendert), inv, "fleet")).toEqual(["Regel 6 — keine Datei unter apps/hub/test/features/fleet/ entspricht packages/core/test/modules/fleet.test.ts"]);
    const freed = { ...inv, testChanges: ["packages/core/test/modules/fleet.test.ts"] };
    expect(movedProblems(treeOf(geaendert), freed, "fleet")).toEqual([]);
  });
});

describe("Obergrenzen und Inventar im Standardmodus", () => {
  it("Ausgangsstand und umgezogenes fleet sind grün", () => {
    expect(defaultProblems(treeOf(START), INVENTORY)).toEqual([]);
    expect(defaultProblems(treeOf(MOVED), INVENTORY)).toEqual([]);
  });

  it("ein Verstoß je Obergrenze", () => {
    const grows = withChanges(START, { "packages/core/src/modules/identity/zusatz.ts": "export const z = 1;\n" });
    expect(defaultProblems(treeOf(grows), INVENTORY)).toEqual(["Obergrenze Zeilen in packages/core/src: 13 > 11"]);
    const newModule = withChanges(START, { "packages/core/src/modules/neu/index.ts": "export const n = 1;\n" });
    expect(defaultProblems(treeOf(newModule), INVENTORY)).toEqual([
      "Obergrenze Zeilen in packages/core/src: 13 > 11",
      "Obergrenze Module: 3 > 2",
      "Modul außerhalb des Inventars: packages/core/src/modules/neu",
    ]);
    const newEdge = withChanges(START, {
      "packages/core/src/modules/identity/index.ts": 'import { fleet } from "../fleet/index.ts"; export const id = fleet;\n',
    });
    expect(defaultProblems(treeOf(newEdge), INVENTORY)).toEqual(["Obergrenze Kanten zwischen core-Modulen: 2 > 1"]);
    const newImporter = withChanges(START, {
      "apps/hub/src/features/identity/presentation/identity.routes.ts": 'import { id } from "@ancientvoid/core";\nexport const routes = id;\n',
    });
    expect(defaultProblems(treeOf(newImporter), INVENTORY)).toEqual(["Obergrenze Feature-Dateien mit Import von @ancientvoid/core: 2 > 1"]);
    const newFolder = withChanges(START, { "packages/core/src/helfer/x.ts": "export const h = 1;\n" });
    expect(defaultProblems(treeOf(newFolder), INVENTORY)).toEqual([
      "Obergrenze Zeilen in packages/core/src: 13 > 11",
      "Ordner außerhalb des Inventars: packages/core/src/helfer",
    ]);
  });

  it("ein Modul ohne Quelle muss die Regeln erfüllen; mit Quelle zählt es als offen", () => {
    const half = withChanges(MOVED, { "apps/hub/src/composition/fleet.ts": undefined });
    expect(defaultProblems(treeOf(half), INVENTORY)).toEqual(["fleet: Regel 4 — apps/hub/src/composition/fleet.ts fehlt"]);
    expect(defaultProblems(treeOf(START), INVENTORY)).toEqual([]);
  });

  it("platform braucht nur Regel 1", () => {
    const platformGone = withChanges(MOVED, { "packages/core/src/platform/db.ts": undefined, "packages/core/test/platform/db.test.ts": undefined });
    expect(defaultProblems(treeOf(platformGone), INVENTORY)).toEqual([]);
    const testsLeft = withChanges(MOVED, { "packages/core/src/platform/db.ts": undefined });
    expect(defaultProblems(treeOf(testsLeft), INVENTORY)).toEqual([
      "platform: Regel 1 — packages/core/test/platform/ enthält noch Dateien",
    ]);
  });
});

describe("--edges, --status, --final", () => {
  it("--edges: fleet importiert identity; identity niemanden", () => {
    expect(edgeProblems(treeOf(START), "fleet")).toEqual(["packages/core/src/modules/fleet/index.ts importiert ../identity/index.ts → Modul identity"]);
    expect(edgeProblems(treeOf(MOVED), "fleet")).toEqual([]);
  });

  it("--status: umgezogen, offen, unvollständig, Zeilen in core; platform genannt", () => {
    const s = statusOf(treeOf(MOVED), INVENTORY);
    expect(s).toMatchObject({ moved: ["fleet"], open: ["identity"], incomplete: [], total: 2, linesInCore: 8, platformLeft: true });
    const half = withChanges(MOVED, { "apps/hub/src/composition/fleet.ts": undefined });
    const h = statusOf(treeOf(half), INVENTORY);
    expect(h).toMatchObject({ moved: [], open: ["identity"], incomplete: [{ module: "fleet", problems: ["Regel 4 — apps/hub/src/composition/fleet.ts fehlt"] }] });
  });

  it("--final: rot solange core besteht oder etwas core importiert; sonst grün", () => {
    const done = withChanges(MOVED, {
      "packages/core/src/platform/db.ts": undefined,
      "packages/core/test/platform/db.test.ts": undefined,
      "packages/core/test/identity.test.ts": undefined,
    });
    expect(finalProblems(treeOf(START))).toEqual([
      "packages/core existiert noch: 8 Datei(en), z. B. packages/core/src/index.ts",
      "importiert noch @ancientvoid/core: apps/hub/src/features/fleet/presentation/fleet.routes.ts",
    ]);
    expect(finalProblems(treeOf(done))).toEqual(["packages/core existiert noch: 2 Datei(en), z. B. packages/core/src/index.ts"]);
    expect(finalProblems(treeOf({ "README.md": "# leer\n" }))).toEqual([]);
  });
});

/* ------------------------------------------------------------------ Sperrklinke gegen main */

const ROUTE_CONTEXT = "apps/hub/src/route-context.ts";
const LEGACY = "apps/hub/src/composition/legacy.ts";
const routeContext = (...fields) => `export interface RouteDeps {\n${fields.map((f) => `  ${f}: unknown;\n`).join("")}}\n`;
/** Datei mit genau `n` Zeilen nach der Zählregel (`split("\n").length`). */
const linesFile = (n) => "x\n".repeat(n - 1);
const BASE = { ...START, [ROUTE_CONTEXT]: routeContext("session", "tokens"), [LEGACY]: linesFile(3) };

describe("Sperrklinke: RouteDeps, legacy.ts und core dürfen gegenüber main nicht wachsen", () => {
  it("routeDepsFields zählt nur die Felder der obersten Ebene von RouteDeps", () => {
    const source = [
      "interface Other { notCounted: string }",
      "export interface RouteDeps {",
      "  /** Kommentar mit fake: string */",
      "  session: SessionApi;",
      "  tokens?: TokenStore;",
      "  readonly db: Db;",
      "  nested: {",
      "    inner: string;",
      "    other: number;",
      "  };",
      "  fn: (a: string, b: number) => Promise<void>;",
      "  method(x: string): void;",
      "  union:",
      "    | A",
      "    | B;",
      "  generic: Map<string, Array<number>>;",
      '  text: "a: b";',
      "}",
    ].join("\n");
    expect(routeDepsFields(source)).toEqual(["session", "tokens", "db", "nested", "fn", "method", "union", "generic", "text"]);
    expect(routeDepsFields("export const x = 1;\n")).toEqual([]);
  });

  it("gleich oder kleiner als main: grün; ein Feld getauscht zählt nicht als Wachstum", () => {
    expect(ratchetProblems(treeOf(BASE), treeOf(BASE))).toEqual([]);
    const smaller = withChanges(BASE, { [ROUTE_CONTEXT]: routeContext("session"), [LEGACY]: linesFile(2) });
    expect(ratchetProblems(treeOf(smaller), treeOf(BASE))).toEqual([]);
    const swapped = withChanges(BASE, { [ROUTE_CONTEXT]: routeContext("session", "anders") });
    expect(ratchetProblems(treeOf(swapped), treeOf(BASE))).toEqual([]);
    expect(ratchetProblems(treeOf(MOVED), treeOf(START))).toEqual([]);
  });

  it("ein neues Feld in RouteDeps ist rot und wird beim Namen genannt", () => {
    const grown = withChanges(BASE, { [ROUTE_CONTEXT]: routeContext("session", "tokens", "skills") });
    const [problem, ...rest] = ratchetProblems(treeOf(grown), treeOf(BASE), "origin/main");
    expect(rest).toEqual([]);
    expect(problem).toContain("Sperrklinke Felder in RouteDeps: 3 > 2 auf origin/main — neu: skills");
  });

  it("legacy.ts wächst: rot", () => {
    const grown = withChanges(BASE, { [LEGACY]: linesFile(4) });
    expect(ratchetProblems(treeOf(grown), treeOf(BASE), "origin/main")).toEqual([
      expect.stringContaining("Sperrklinke Zeilen in apps/hub/src/composition/legacy.ts: 4 > 3 auf origin/main"),
    ]);
  });

  it("neue Kante, neue Feature-Datei mit core-Import, neues Modul: je rot", () => {
    const edge = withChanges(BASE, { "packages/core/src/modules/identity/index.ts": 'import { fleet } from "../fleet/index.ts";\nexport const id = fleet;\n' });
    expect(ratchetProblems(treeOf(edge), treeOf(BASE))).toEqual([expect.stringContaining("Sperrklinke Kanten zwischen core-Modulen: 2 > 1 auf origin/main — neu: identity → fleet")]);
    const file = withChanges(BASE, { "apps/hub/src/features/identity/presentation/x.ts": 'import { id } from "@ancientvoid/core";\nexport const x = id;\n' });
    expect(ratchetProblems(treeOf(file), treeOf(BASE))).toEqual([
      expect.stringContaining("Sperrklinke Feature-Dateien mit Import von @ancientvoid/core: 2 > 1 auf origin/main — neu: apps/hub/src/features/identity/presentation/x.ts"),
    ]);
    const module = withChanges(BASE, { "packages/core/src/modules/player/index.ts": "export const p = 1;\n" });
    expect(ratchetProblems(treeOf(module), treeOf(BASE))).toEqual([expect.stringContaining("Sperrklinke Module: 3 > 2 auf origin/main — neu: player")]);
  });

  it("core darf um höchstens CORE_LINES_SLACK Zeilen wachsen (Fehlerbehebungen), darüber rot", () => {
    const core = (n) => withChanges(BASE, { "packages/core/src/modules/identity/fix.ts": linesFile(n) });
    const base = survey(treeOf(BASE)).coreLines;
    expect(ratchetProblems(treeOf(core(CORE_LINES_SLACK)), treeOf(BASE))).toEqual([]);
    expect(ratchetProblems(treeOf(core(CORE_LINES_SLACK + 1)), treeOf(BASE))).toEqual([
      `Sperrklinke Zeilen in packages/core/src: ${base + CORE_LINES_SLACK + 1} > ${base} + ${CORE_LINES_SLACK} auf origin/main`,
    ]);
  });
});

/* ------------------------------------------------------------------ CLI im Mini-Repo */

describe("CLI im Mini-Repo", () => {
  let dir;
  const git = (...args) => execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "user.name=t", "-c", "user.email=t@example.org", ...args], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] });
  const write = (files) => {
    for (const [p, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), content);
    }
  };
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, "--root", dir, ...args], { encoding: "utf8" });
  /** Stand auf der Platte: Weggefallenes löschen, Neues schreiben — ohne `git add`. */
  const sync = (files) => {
    for (const p of Object.keys(START)) if (!(p in files)) rmSync(join(dir, p), { force: true });
    write(files);
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "core-migration-"));
    write(START);
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "start");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("ohne Inventar: Hinweis auf --freeze, Exit 2", () => {
    const r = cli();
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("--freeze");
  });

  it("--freeze HEAD schreibt das Inventar genau einmal", () => {
    const r = cli("--freeze", "HEAD");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("3 Einträge, 8 Zeilen, 5 Testdateien, 6 Tests, 12 Prüfungen");
    const inv = JSON.parse(readFileSync(join(dir, ".core-migration.json"), "utf8"));
    expect(inv.limits).toEqual({ coreLines: 11, modules: 2, edges: 1, featureFilesImportingCore: 1 });
    expect(inv.frozenAt).toMatch(/^[0-9a-f]{40}$/);
    const again = cli("--freeze", "HEAD");
    expect(again.status).toBe(2);
    expect(again.stderr).toContain("eingefroren");
  });

  it("--freeze mit unbekanntem Stand: Exit 2, keine Datei", () => {
    const r = cli("--freeze", "gibt-es-nicht");
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("unbekannter Stand: gibt-es-nicht");
    expect(cli().status).toBe(2);
  });

  it("Standardmodus: grün auf dem Ausgangsstand, rot wenn core wächst", () => {
    cli("--freeze", "HEAD");
    expect(cli().status).toBe(0);
    write({ "packages/core/src/modules/fleet/zusatz.ts": "export const z = 1;\n" });
    const r = cli();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Obergrenze Zeilen in packages/core/src: 13 > 11");
  });

  it("Standardmodus ohne origin/main: Sperrklinke sichtbar übersprungen, nicht still", () => {
    cli("--freeze", "HEAD");
    const r = cli();
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Sperrklinke übersprungen — origin/main ist hier nicht auflösbar");
  });

  it("Standardmodus mit origin/main: ein neues RouteDeps-Feld ist rot, --ref wählt den Vergleichsstand", () => {
    write({ [ROUTE_CONTEXT]: routeContext("session", "tokens") });
    git("add", "-A");
    git("commit", "-q", "-m", "route-context");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    cli("--freeze", "HEAD");
    expect(cli().stdout).toContain("OK");
    write({ [ROUTE_CONTEXT]: routeContext("session", "tokens", "skills") });
    const r = cli();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Sperrklinke Felder in RouteDeps: 3 > 2 auf origin/main — neu: skills");
    const other = cli("--ref", "gibt-es-nicht");
    expect(other.status).toBe(0);
    expect(other.stdout).toContain("Sperrklinke übersprungen — gibt-es-nicht ist hier nicht auflösbar");
    expect(cli("--status").stdout).toContain("Felder in RouteDeps 3");
  });

  it("--moved: erst Regel 1, nach dem Umzug grün", () => {
    cli("--freeze", "HEAD");
    const before = cli("--moved", "fleet");
    expect(before.status).toBe(1);
    expect(before.stderr).toContain("fleet: Regel 1 — packages/core/src/modules/fleet/ enthält noch Dateien");
    sync(MOVED);
    const after = cli("--moved", "fleet");
    expect(after.stderr).toBe("");
    expect(after.stdout).toContain("fleet ist umgezogen (Regeln 1–6)");
    expect(cli("--moved", "platform").status).toBe(2);
    expect(cli("--moved", "nie-da").status).toBe(2);
  });

  it("--status ist immer grün und nennt den Stand", () => {
    cli("--freeze", "HEAD");
    expect(cli("--status").stdout).toContain("0 von 2 Modulen umgezogen, 11 Zeilen noch in core");
    sync(MOVED);
    const r = cli("--status");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("1 von 2 Modulen umgezogen, 8 Zeilen noch in core");
    expect(r.stdout).toContain("offen (1): identity");
  });

  it("--edges: rot bei der Kante, grün als Port", () => {
    cli("--freeze", "HEAD");
    expect(cli("--edges", "fleet").status).toBe(1);
    expect(cli("--edges", "identity").status).toBe(0);
    write({ "packages/core/src/modules/fleet/index.ts": "export const fleet = 1;\n" });
    const r = cli("--edges", "fleet");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("fleet importiert kein anderes core-Modul");
  });

  it("--final: rot, solange core besteht oder etwas core importiert", () => {
    const r = cli("--final");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("packages/core existiert noch");
    expect(r.stderr).toContain("importiert noch @ancientvoid/core: apps/hub/src/features/fleet/presentation/fleet.routes.ts");
  });

  it("was git ignoriert oder was gelöscht ist, zählt nicht", () => {
    cli("--freeze", "HEAD");
    write({ ".gitignore": "packages/core/src/modules/ignoriert/\n", "packages/core/src/modules/ignoriert/x.ts": "export const x = 1;\n" });
    expect(cli().status).toBe(0);
    rmSync(join(dir, "packages/core/test/identity.test.ts"));
    const r = cli("--moved", "identity");
    expect(r.stderr).not.toContain("Regel 1 — packages/core/test/identity.test.ts");
  });
});

/* ------------------------------------------------------------------ Tabelle 3.3 */

const FROZEN = "1088bbeb";
const hasFrozen = spawnSync("git", ["rev-parse", "--verify", "--quiet", `${FROZEN}^{commit}`], { cwd: REPO }).status === 0;

describe.skipIf(!hasFrozen)(`Tabelle 3.3 des Epics, gemessen auf ${FROZEN} (fehlt im flachen Klon)`, () => {
  /** @type {ReturnType<typeof readRevision>} */
  let tree;
  let inventory;
  let edges;
  const rows = () =>
    [...readFileSync(join(REPO, "epics", "done", "EPIC-P106-backend-umzug-aus-core.md"), "utf8").matchAll(/^\|\s*\d+\s*\|\s*`([\w-]+)`\s*\|\s*\d+\s*\|[^|]*\|\s*([\d.]+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*([\d.]+)\s*\|\s*(.*?)\s*\|$/gm)].map((m) => ({
      module: m[1],
      lines: Number(m[2].replace(/\./g, "")),
      testFiles: Number(m[3]),
      tests: Number(m[4]),
      expects: Number(m[5].replace(/\./g, "")),
      // Spalte „Ports für": die ausgehenden Kanten des Moduls, „–" bedeutet keine.
      ports: [...m[6].matchAll(/`([\w-]+)`/g)].map((x) => x[1]).sort(),
    }));
  beforeAll(() => {
    if (!hasFrozen) return;
    const sha = execFileSync("git", ["rev-parse", FROZEN], { cwd: REPO, encoding: "utf8" }).trim();
    tree = readRevision(REPO, sha);
    inventory = parseInventory(buildInventory(tree, sha));
    edges = survey(tree).edges;
  });

  it("--freeze misst Zahl für Zahl wie die Tabelle: Zeilen, Testdateien, Tests, Prüfungen, Ports", () => {
    const table = rows();
    expect([...inventory.modules.map((m) => m.module)].sort()).toEqual([...table.map((r) => r.module)].sort());
    for (const row of table) {
      const entry = inventory.modules.find((m) => m.module === row.module);
      expect(entry, row.module).toMatchObject({ feature: row.module === "platform" ? null : row.module, lines: row.lines, testFiles: row.testFiles, tests: row.tests, expects: row.expects });
      expect(Object.keys(entry.originalTests), row.module).toHaveLength(row.testFiles);
      expect(
        edges.filter((e) => e.from === row.module).map((e) => e.to).sort(),
        row.module,
      ).toEqual(row.ports);
    }
    expect(table).toHaveLength(48);
    expect(inventory.limits).toMatchObject({ modules: 47, edges: 34, featureFilesImportingCore: 60, coreLines: 48506 });
  });

  it("auf dem eingefrorenen Stand ist der Check grün", () => {
    expect(defaultProblems(tree, inventory)).toEqual([]);
  });
});
