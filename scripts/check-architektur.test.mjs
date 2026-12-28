/**
 * EPIC-P112 T112.1 — Fixture-Test je Messgröße und Modus für check:architektur.
 * Jede Messgröße hat einen Stand, der rot ist, bevor die Zählung stimmt, und
 * den reparierten Stand, der den Zielwert trifft.
 * N19 (presentation ohne I/O) kam mit T112.118 dazu; die PWA-I/O-Erkennung
 * „Bezeichner als Wert“ ebenfalls.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  atTarget,
  densePwaAppImportLines,
  isLegacyStructureSpec,
  legacyStructureImporters,
  measure,
  metricProblems,
  note1Problems,
  parseArgs,
  ratchetProblems,
  run,
  standDerivationHits,
  treeOf,
} from "./check-architektur.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const SCRIPT = join(REPO, "scripts", "check-architektur.mjs");
// Fixture-Bäume messen ohne N10: sonst startet jeder Aufruf check-di über den ganzen Arbeitsbaum.
const N10_FREE = { n10: { value: 0, entries: [] } };

const cleanHub = {
  "apps/hub/src/main.ts": "export {};\n",
  "apps/hub/src/index.ts": "export {};\n",
  "apps/hub/src/composition/demo.ts": "export const wireDemo = () => ({});\n",
  "apps/hub/src/features/demo/index.ts":
    "export function createDemoFeature(_deps: object) {\n  return {};\n}\n",
  "apps/hub/src/features/demo/domain/rule.ts": "export const rule = 1;\n",
  "apps/hub/src/features/demo/application/use.ts": "export const use = () => 1;\n",
  "apps/hub/src/shared/session/x.ts": "export {};\n",
};
const cleanPwa = {
  "apps/pwa/src/app/main.tsx": "export const App = () => null;\n",
  "apps/pwa/src/features/vault/index.ts": "export function createVaultFeature() { return {}; }\n",
  "apps/pwa/src/features/vault/domain/t.ts": "export type T = 1;\n",
  "apps/pwa/src/features/vault/application/use.ts": "export const use = () => 1;\n",
  "apps/pwa/src/features/vault/infrastructure/api.ts": "export const api = {};\n",
  "apps/pwa/src/features/vault/presentation/V.tsx": "export const V = () => null;\n",
  "apps/pwa/src/shared/session/client.ts": "export {};\n",
  "apps/pwa/src/shared/i18n/index.ts": "export {};\n",
  "apps/pwa/src/shared/i18n/format.ts": "export {};\n",
  "apps/pwa/src/shared/i18n/day-label.ts": "export {};\n",
  "apps/pwa/src/shared/i18n/de.ts": "export {};\n",
  "apps/pwa/src/shared/i18n/en.ts": "export {};\n",
  "apps/pwa/src/shared/i18n/de/common.ts": "export {};\n",
  "apps/pwa/src/shared/i18n/en/common.ts": "export {};\n",
  ".shared-allowlist.json": JSON.stringify({
    entries: [
      { path: "session", adr: "ADR-0146" },
      { path: "i18n", adr: "ADR-0146" },
    ],
  }),
  ".max-lines-exceptions.json": "[]\n",
  ".dependency-cruiser-known-violations.json": "[]\n",
  "eslint-suppressions.json": "{}\n",
  "apps/hub/test/demo.test.ts":
    'import { it, expect } from "vitest";\nit("ok", () => { expect(1).toBe(1); });\n',
};

const CLEAN = { ...cleanHub, ...cleanPwa };

describe("parseArgs", () => {
  it("erkennt Modi und Scope", () => {
    expect(parseArgs(["--status"]).mode).toBe("status");
    expect(parseArgs(["--note-1"]).mode).toBe("note-1");
    expect(parseArgs(["--metric", "N8", "--scope", "hub/sessions"])).toMatchObject({
      mode: "metric",
      metric: "N8",
      scope: "hub/sessions",
    });
    expect(parseArgs(["--metric", "N99"]).error).toMatch(/ungültig/);
  });
});

describe("Messgrößen — rot dann Ziel", () => {
  it("N1 zählt @ancientvoid/core-Importe und packages/core", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/application/use.ts":
          'import { x } from "@ancientvoid/core";\nexport const use = () => x;\n',
        "packages/core/src/index.ts": "export {};\n",
      }),
    );
    expect(bad.N1.value).toBeGreaterThan(0);
    expect(atTarget(measure(treeOf(CLEAN)).N1)).toBe(true);
  });

  it("N2 zählt RouteDeps-Felder", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/route-context.ts":
          "export interface RouteDeps {\n  a: number;\n  b: string;\n}\nexport function createRouteContext() { return { a: 1, b: \"x\", c: true }; }\n",
      }),
    );
    expect(bad.N2.value).toBe(2);
    expect(bad.N3.value).toBe(3);
    expect(atTarget(measure(treeOf(CLEAN)).N2)).toBe(true);
    expect(atTarget(measure(treeOf(CLEAN)).N3)).toBe(true);
  });

  it("N4 zählt Zeilen in legacy.ts", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/composition/legacy.ts": "a\nb\nc\n",
      }),
    );
    expect(bad.N4.value).toBe(4);
    expect(atTarget(measure(treeOf(CLEAN)).N4)).toBe(true);
  });

  it("N5 zählt Importe von route-context", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/presentation/r.ts":
          'import type { RouteContext } from "../../../route-context.ts";\nexport type T = RouteContext;\n',
      }),
    );
    expect(bad.N5.value).toBe(1);
    expect(atTarget(measure(treeOf(CLEAN)).N5)).toBe(true);
  });

  it("N6 Hub: I/O in application; path/url erlaubt; crypto zählt; util type ok", () => {
    const withFs = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/application/use.ts":
          'import { readFileSync } from "node:fs";\nexport const use = () => readFileSync("x");\n',
      }),
    );
    expect(withFs.N6.hub).toBe(1);

    const withPath = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/application/use.ts":
          'import { join } from "node:path";\nexport const use = () => join("a", "b");\n',
      }),
    );
    expect(withPath.N6.hub).toBe(0);

    const withCrypto = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/application/use.ts":
          'import { randomUUID } from "node:crypto";\nexport const use = () => randomUUID();\n',
      }),
    );
    expect(withCrypto.N6.hub).toBe(1);

    const withUtilType = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/application/use.ts":
          'import type { InspectOptions } from "node:util";\nexport type T = InspectOptions;\nexport const use = () => 1;\n',
      }),
    );
    expect(withUtilType.N6.hub).toBe(0);

    const withFetch = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/application/use.ts":
          'export const use = () => fetch("http://x");\n',
      }),
    );
    expect(withFetch.N6.hub).toBe(1);
  });

  it("N6 PWA: Browser-I/O in application/domain", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/pwa/src/features/vault/application/use.ts":
          "export const use = () => localStorage.getItem(\"k\");\n",
      }),
    );
    expect(bad.N6.pwa).toBe(1);
  });

  it("N7 zählt extends außer *Error", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/domain/rule.ts":
          "export class A {}\nexport class B extends A {}\nexport class E extends Error {}\n",
      }),
    );
    expect(bad.N7.value).toBe(1);
    expect(atTarget(measure(treeOf(CLEAN)).N7)).toBe(true);
  });

  it("N8 zählt Top-Einträge außerhalb der Zielstruktur", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/platform/auth.ts": "export {};\n",
        "apps/hub/src/modules/x.ts": "export {};\n",
      }),
    );
    expect(bad.N8.value).toBe(2);
    expect(bad.N8.entries).toEqual(
      expect.arrayContaining(["apps/hub/src/platform", "apps/hub/src/modules"]),
    );
    expect(atTarget(measure(treeOf(CLEAN)).N8)).toBe(true);
  });

  it("import-konflikt (T112.7): PWA app/*.tsx mit >3 Namen je Zeile", () => {
    const bad = treeOf({
      ...CLEAN,
      "apps/pwa/src/app/App.tsx":
        'import { a, b, c, d } from "./x.ts";\nexport const App = () => null;\n',
      "apps/pwa/src/app/ok.tsx": 'import {\n  a,\n  b,\n} from "./x.ts";\nexport const Ok = () => null;\n',
    });
    const hits = densePwaAppImportLines(bad);
    expect(hits.some((h) => h.path.endsWith("App.tsx") && h.count === 4)).toBe(true);
    expect(hits.every((h) => !h.path.endsWith("ok.tsx"))).toBe(true);
  });

  it("zielstruktur (T112.5): Legacy-Importeure und Ratchet für neue Dateien", () => {
    expect(isLegacyStructureSpec("../../../platform/auth.ts")).toBe(true);
    expect(isLegacyStructureSpec("../../../modules/session-diff.ts")).toBe(true);
    expect(isLegacyStructureSpec("../../route-context.ts")).toBe(true);
    expect(isLegacyStructureSpec("./ports.ts")).toBe(false);
    const withImporter = treeOf({
      ...CLEAN,
      "apps/hub/src/platform/auth.ts": "export const extractToken = () => '';\n",
      "apps/hub/src/features/demo/presentation/r.ts":
        'import { extractToken } from "../../../platform/auth.ts";\nexport const r = extractToken;\n',
    });
    expect(legacyStructureImporters(withImporter)).toContain(
      "apps/hub/src/features/demo/presentation/r.ts",
    );
    const base = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/platform/auth.ts": "export const extractToken = () => '';\n",
      }),
    );
    const worse = measure(withImporter);
    const problems = ratchetProblems(worse, base);
    expect(problems.some((p) => p.startsWith("zielstruktur:"))).toBe(true);
    expect(ratchetProblems(base, base)).toEqual([]);
  });

  it("N9 zählt Features ohne create*Feature oder composition", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/orphan/index.ts": "export const x = 1;\n",
      }),
    );
    expect(bad.N9.entries.some((e) => e.feature === "orphan")).toBe(true);
    expect(atTarget(measure(treeOf(CLEAN)).N9)).toBe(true);
  });

  it("N10 ist pending ohne n10-Snapshot; mit Snapshot zählt unusedDeps (T112.6)", () => {
    const m = measure(treeOf(CLEAN));
    expect(m.N10.pending).toBe(true);
    const withN10 = measure(treeOf(CLEAN), {
      n10: {
        value: 2,
        entries: [
          { file: "apps/hub/src/features/demo/index.ts", field: "a" },
          { file: "apps/hub/src/features/demo/index.ts", field: "b" },
        ],
      },
    });
    expect(withN10.N10.pending).toBe(false);
    expect(withN10.N10.value).toBe(2);
    expect(atTarget(withN10.N10)).toBe(false);
  });

  it("N11 zählt max-lines-Ausnahmen unter apps/*/src", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        ".max-lines-exceptions.json": JSON.stringify([
          { path: "apps/hub/src/features/demo/application/use.ts", lines: 500 },
          { path: "packages/contracts/src/x.ts", lines: 500 },
        ]),
      }),
    );
    expect(bad.N11.value).toBe(1);
    expect(atTarget(measure(treeOf(CLEAN)).N11)).toBe(true);
  });

  it("N12 zählt PWA-Feature-Zeilen außerhalb der Schichten", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/pwa/src/features/vault/legacy-helper.ts": "a\nb\nc\n",
      }),
    );
    expect(bad.N12.value).toBe(4);
    expect(atTarget(measure(treeOf(CLEAN)).N12)).toBe(true);
  });

  it("N13 zählt shared außerhalb der Allowlist", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/pwa/src/shared/extra/x.ts": "line\n",
      }),
    );
    expect(bad.N13.value).toBeGreaterThan(0);
  });

  it("N14 zählt Feature-i18n außer Keep-Liste und common", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        "apps/pwa/src/shared/i18n/de/vault.ts": "a\nb\n",
      }),
    );
    expect(bad.N14.value).toBe(3);
    expect(atTarget(measure(treeOf(CLEAN)).N14)).toBe(true);
  });

  it("N15/N16 zählen Baseline- und Suppressions-Einträge", () => {
    const bad = measure(
      treeOf({
        ...CLEAN,
        ".dependency-cruiser-known-violations.json": JSON.stringify([
          { from: "apps/hub/src/features/demo/x.ts", to: "y", rule: { name: "features-isoliert" } },
        ]),
        "eslint-suppressions.json": JSON.stringify({
          "apps/hub/src/features/demo/x.ts": { "no-restricted-imports": { count: 2 } },
        }),
      }),
    );
    expect(bad.N15.value).toBe(1);
    expect(bad.N16.value).toBe(2);
  });

  it("N17 misst maxScc und no-circular", () => {
    const cyclic = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/a/index.ts":
          'import "../b/index.ts";\nexport function createAFeature() { return {}; }\n',
        "apps/hub/src/composition/a.ts": "export {};\n",
        "apps/hub/src/features/b/index.ts":
          'import "../a/index.ts";\nexport function createBFeature() { return {}; }\n',
        "apps/hub/src/composition/b.ts": "export {};\n",
        ".dependency-cruiser-known-violations.json": JSON.stringify([
          { from: "apps/hub/src/features/a/index.ts", to: "apps/hub/src/features/b/index.ts", rule: { name: "no-circular" } },
        ]),
      }),
    );
    expect(cyclic.N17.value.maxScc).toBeGreaterThanOrEqual(2);
    expect(cyclic.N17.value.noCircular).toBe(1);
  });

  it("N20: hubctl importiert Features nur über index.ts und composition/ nur in cli.ts", () => {
    const hubctl = (files) => measure(treeOf({ ...CLEAN, ...files })).N20;
    expect(hubctl({}).value).toBe(0);
    expect(
      hubctl({
        "apps/hubctl/src/cli.ts":
          'import { a } from "../../hub/src/features/demo/index.ts";\nconst { w } = await import("../../hub/src/composition/demo.ts");\n',
      }).value,
    ).toBe(0);
    const deep = hubctl({
      "apps/hubctl/src/a.ts": 'import { r } from "../../hub/src/features/demo/domain/rule.ts";\n',
      "apps/hubctl/src/b.ts": 'import { w } from "../../hub/src/composition/demo.ts";\n',
    });
    expect(deep.value).toBe(2);
    expect(deep.entries).toEqual(["apps/hubctl/src/a.ts", "apps/hubctl/src/b.ts"]);
  });

  it("N18 zählt Tests und expects", () => {
    const m = measure(treeOf(CLEAN));
    expect(m.N18.value.tests).toBeGreaterThanOrEqual(1);
    expect(m.N18.value.expects).toBeGreaterThanOrEqual(1);
  });
});

describe("N19 — presentation ohne I/O (T112.118)", () => {
  const HUB_PRES = "apps/hub/src/features/demo/presentation/r.ts";
  const PWA_PRES = "apps/pwa/src/features/vault/presentation/V.tsx";

  it("N19 Hub: Wertimport, import() und require aus der I/O-Liste in presentation/ zählen", () => {
    const valueImport = measure(
      treeOf({ ...CLEAN, [HUB_PRES]: 'import { request } from "node:https";\nexport const r = request;\n' }),
    );
    expect(valueImport.N19.hub).toBe(1);
    expect(valueImport.N19.value).toBe(1);
    expect(valueImport.N19.entries).toEqual([HUB_PRES]);
    expect(atTarget(valueImport.N19)).toBe(false);
    // N6 bleibt bei application/ — presentation ist nicht doppelt gezählt
    expect(valueImport.N6.value).toBe(0);

    for (const src of [
      'export const r = () => import("node:fs");\n',
      'export const r = require("node:child_process");\n',
      'import { randomUUID } from "node:crypto";\nexport const r = () => randomUUID();\n',
      'import { connect, type TLSSocket } from "node:tls";\nexport const r = (s: TLSSocket) => connect(s);\n',
    ]) {
      expect(measure(treeOf({ ...CLEAN, [HUB_PRES]: src })).N19.hub, src).toBe(1);
    }
  });

  it("N19 Hub: import type, path/url, Kommentar und Zeichenkette sind sauber; fetch zählt nicht (nur N6)", () => {
    const clean = measure(
      treeOf({
        ...CLEAN,
        [HUB_PRES]:
          'import type { Server } from "node:https";\nimport { join } from "node:path";\n// import { readFileSync } from "node:fs";\nconst s = "import(\\"node:fs\\")";\nexport const r = (x: string) => join(x, String(s.length));\n',
      }),
    );
    expect(clean.N19.hub).toBe(0);
    expect(atTarget(clean.N19)).toBe(true);

    // Epic T112.118 nennt für den Hub nur den Wertimport; globales fetch( wird dort
    // gesondert berichtet und bleibt allein N6 (application/).
    const withFetch = measure(treeOf({ ...CLEAN, [HUB_PRES]: 'export const r = () => fetch("http://x");\n' }));
    expect(withFetch.N19.hub).toBe(0);
    expect(atTarget(withFetch.N19)).toBe(true);
  });

  it("N19 PWA: Browser-I/O als Wert in presentation/; Kommentar und Zeichenkette zählen nicht", () => {
    const bad = measure(treeOf({ ...CLEAN, [PWA_PRES]: 'export const V = () => localStorage.getItem("k");\n' }));
    expect(bad.N19.pwa).toBe(1);
    expect(bad.N19.entries).toEqual([PWA_PRES]);
    expect(bad.N6.value).toBe(0);

    for (const src of [
      'export const ws = new WebSocket("wss://x");\n',
      'export const es = new EventSource("/e");\n',
      'export const f = () => fetch("/x");\n',
      'export const s = () => sessionStorage.setItem("k", "v");\n',
      'export const db = () => indexedDB.open("x");\n',
    ]) {
      expect(measure(treeOf({ ...CLEAN, [PWA_PRES]: src })).N19.pwa, src).toBe(1);
    }

    const clean = measure(
      treeOf({
        ...CLEAN,
        [PWA_PRES]:
          '// localStorage bleibt draußen\nexport const fehler = "WebSocket-Fehler";\nexport const V = () => fehler;\n',
      }),
    );
    expect(clean.N19.pwa).toBe(0);
    expect(atTarget(clean.N19)).toBe(true);
  });

  it("N19 Scope: je Feature rot, sauberes Feature grün; Ratchet sperrt neue Einträge", () => {
    const tree = treeOf({
      ...CLEAN,
      [HUB_PRES]: 'import { request } from "node:https";\nexport const r = request;\n',
      "apps/hub/src/features/other/presentation/r.ts": 'import { homedir } from "node:os";\nexport const r = homedir;\n',
      "apps/hub/src/features/other/index.ts": "export function createOtherFeature() { return {}; }\n",
      "apps/hub/src/composition/other.ts": "export {};\n",
      [PWA_PRES]: 'export const V = () => localStorage.getItem("k");\n',
    });
    const m = measure(tree);
    expect(m.N19.value).toBe(3);
    expect(m.N19.hub).toBe(2);
    expect(m.N19.pwa).toBe(1);
    expect(metricProblems(m, "N19", "hub/demo")).toEqual(["N19@hub/demo: Ist=1 (Hub 1, PWA 0) Ziel=0"]);
    expect(metricProblems(m, "N19", "hub/other")).toEqual(["N19@hub/other: Ist=1 (Hub 1, PWA 0) Ziel=0"]);
    expect(metricProblems(m, "N19", "pwa/vault")).toEqual(["N19@pwa/vault: Ist=1 (Hub 0, PWA 1) Ziel=0"]);
    expect(metricProblems(m, "N19")).toEqual(["N19: Ist=3 (Hub 2, PWA 1) Ziel=0"]);
    // Gleicher Name, andere App: hub/vault und pwa/demo haben keine Treffer
    expect(metricProblems(m, "N19", "pwa/demo")).toEqual([]);
    expect(metricProblems(m, "N19", "hub/vault")).toEqual([]);

    const base = measure(treeOf(CLEAN));
    // Sperrklinke: je Eintrag und skalare Verschlechterung gegen die Merge-Basis
    expect(ratchetProblems(m, base)).toEqual([
      "N19: 3 neue Einträge (z. B. apps/hub/src/features/demo/presentation/r.ts, apps/hub/src/features/other/presentation/r.ts, apps/pwa/src/features/vault/presentation/V.tsx)",
      "N19: 3 > 0 auf Basis",
    ]);
    expect(ratchetProblems(base, m)).toEqual([]);
  });

  it("note-1 nennt N19 bei einem Treffer; parseArgs nimmt N19 an und weist N27 ab", () => {
    const bad = note1Problems(measure(treeOf({ ...CLEAN, [HUB_PRES]: 'import { request } from "node:https";\n' })));
    expect(bad.filter((p) => p.startsWith("N19:"))).toEqual(["N19: Ist=1 (Hub 1, PWA 0) Ziel=0"]);
    expect(note1Problems(measure(treeOf(CLEAN))).some((p) => p.startsWith("N19:"))).toBe(false);

    expect(parseArgs(["--metric", "N19", "--scope", "hub/demo"])).toMatchObject({ mode: "metric", metric: "N19", scope: "hub/demo" });
    expect(parseArgs(["--metric", "N27"]).error).toMatch(/ungültig/);
  });

  it("CLI: --metric N19 --json nennt den Eintrag; --note-1 und --status --json enthalten N19", () => {
    const tree = treeOf({ ...CLEAN, [HUB_PRES]: 'import { request } from "node:https";\nexport const r = request;\n' });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let codes;
    try {
      codes = [
        run(["--metric", "N19", "--scope", "hub/demo", "--json"], { tree, n10: { value: 0, entries: [] } }),
        run(["--note-1", "--json"], { tree, n10: { value: 0, entries: [] } }),
        run(["--status", "--json"], { tree, n10: { value: 0, entries: [] } }),
      ];
    } finally {
      error.mockRestore();
    }
    const lines = log.mock.calls.map((c) => String(c[0]));
    log.mockRestore();
    expect(codes).toEqual([1, 1, 0]);
    expect(JSON.parse(lines[0])).toMatchObject({
      ok: false,
      metric: "N19",
      scope: "hub/demo",
      problems: ["N19@hub/demo: Ist=1 (Hub 1, PWA 0) Ziel=0"],
      snapshot: { value: 1, hub: 1, pwa: 0, entryCount: 1, entries: [HUB_PRES] },
    });
    expect(JSON.parse(lines[1]).problems).toContain("N19: Ist=1 (Hub 1, PWA 0) Ziel=0");
    expect(JSON.parse(lines[2]).metrics.N19).toMatchObject({ id: "N19", value: 1, hub: 1, pwa: 0, entries: [HUB_PRES] });
  });

  it("Beispieldateien unter test/fixtures/arch-note/n19-presentation-io: Treffer und saubere Gegenstücke", () => {
    const dir = join(REPO, "test", "fixtures", "arch-note", "n19-presentation-io");
    const HUB = "apps/hub/src/features/demo/presentation/";
    const PWA = "apps/pwa/src/features/vault/presentation/";
    const n19 = (name, path) => measure(treeOf({ ...CLEAN, [path]: readFileSync(join(dir, name), "utf8") })).N19.entries;
    expect(n19("hub-route-io.ts", `${HUB}peers.ts`)).toEqual([`${HUB}peers.ts`]);
    expect(n19("hub-route-port.ts", `${HUB}peer-antwort.ts`)).toEqual([]);
    expect(n19("pwa-pane-io.tsx", `${PWA}Suche.tsx`)).toEqual([`${PWA}Suche.tsx`]);
    expect(n19("pwa-pane-haken.tsx", `${PWA}Knopf.tsx`)).toEqual([]);
    expect(n19("pwa-labels.ts", "apps/pwa/src/features/vault/domain/labels.ts")).toEqual([]);
  });
});

describe("N6 Hub: require eines I/O-Moduls (Lücke gefunden mit T112.118)", () => {
  const USE = "apps/hub/src/features/demo/application/use.ts";

  it("zählt require('node:fs') in application; fremdes Modul und Kommentar nicht", () => {
    const withRequire = measure(treeOf({ ...CLEAN, [USE]: 'export const r = require("node:fs");\n' }));
    expect(withRequire.N6.hub).toBe(1);
    expect(withRequire.N6.entries).toEqual([USE]);

    const other = measure(treeOf({ ...CLEAN, [USE]: 'export const r = require("left-pad");\n' }));
    expect(other.N6.hub).toBe(0);

    const commented = measure(
      treeOf({ ...CLEAN, [USE]: '// const fs = require("node:fs");\nexport const use = () => 1;\n' }),
    );
    expect(commented.N6.hub).toBe(0);
  });

  it("Scope zeigt den Anteil des Features, nicht den der ganzen App", () => {
    const m = measure(
      treeOf({
        ...CLEAN,
        [USE]: 'export const r = require("node:fs");\n',
        "apps/hub/src/features/other/application/use.ts": 'export const r = require("node:fs");\n',
        "apps/pwa/src/features/vault/application/use.ts": 'export const use = () => fetch("/x");\n',
      }),
    );
    expect(m.N6).toMatchObject({ value: 3, hub: 2, pwa: 1 });
    expect(metricProblems(m, "N6", "hub/demo")).toEqual(["N6@hub/demo: Ist=1 (Hub 1, PWA 0) Ziel=0"]);
    expect(metricProblems(m, "N6", "pwa/vault")).toEqual(["N6@pwa/vault: Ist=1 (Hub 0, PWA 1) Ziel=0"]);
  });
});

describe("Ratchet und note-1", () => {
  it("ratchet meldet neue Listen-Einträge und Wachstum", () => {
    const base = measure(treeOf(CLEAN));
    const worse = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/platform/auth.ts": "export {};\n",
      }),
    );
    const problems = ratchetProblems(worse, base);
    expect(problems.some((p) => p.startsWith("N8"))).toBe(true);
  });

  it("ratchet akzeptiert Schrumpfen", () => {
    const base = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/platform/auth.ts": "export {};\n",
      }),
    );
    const better = measure(treeOf(CLEAN));
    expect(ratchetProblems(better, base)).toEqual([]);
  });

  it("N15-Ratchet erlaubt Erst-Baseline einer neuen Regel (T112.3)", () => {
    const base = measure(
      treeOf({
        ...CLEAN,
        ".dependency-cruiser-known-violations.json": JSON.stringify([
          { from: "a.ts", to: "b.ts", rule: { name: "features-isoliert" } },
        ]),
      }),
    );
    const withNewRule = measure(
      treeOf({
        ...CLEAN,
        ".dependency-cruiser-known-violations.json": JSON.stringify([
          { from: "a.ts", to: "b.ts", rule: { name: "features-isoliert" } },
          { from: "c.ts", to: "os", rule: { name: "application-ohne-io" } },
        ]),
      }),
    );
    expect(ratchetProblems(withNewRule, base)).toEqual([]);
  });

  it("note-1 ist rot solange N8 > 0, grün auf CLEAN (ohne N10)", () => {
    const bad = note1Problems(
      measure(
        treeOf({
          ...CLEAN,
          "apps/hub/src/platform/x.ts": "export {};\n",
        }),
      ),
    );
    expect(bad.some((p) => p.startsWith("N8"))).toBe(true);
    expect(note1Problems(measure(treeOf(CLEAN))).every((p) => !p.startsWith("N8"))).toBe(true);
  });

  it("metric mit Scope filtert Einträge", () => {
    const m = measure(
      treeOf({
        ...CLEAN,
        "apps/hub/src/features/demo/application/use.ts":
          'import { readFileSync } from "node:fs";\nexport const use = () => readFileSync("x");\n',
        "apps/hub/src/features/other/application/use.ts":
          'import { readFileSync } from "node:fs";\nexport const use = () => readFileSync("x");\n',
        "apps/hub/src/features/other/index.ts":
          "export function createOtherFeature() { return {}; }\n",
        "apps/hub/src/composition/other.ts": "export {};\n",
      }),
    );
    expect(metricProblems(m, "N6", "hub/demo")).toEqual(
      expect.arrayContaining([expect.stringMatching(/N6@hub\/demo/)]),
    );
    // anderer Scope allein: demo ist nicht in other → wenn nur other gefiltert und noch Treffer
    expect(metricProblems(m, "N6", "hub/other").length).toBeGreaterThan(0);
  });
});

describe("N6 und N19 (PWA): Schlüssel ist kein Treffer, Eigenschaft des globalen Objekts schon", () => {
  const PWA_PRES = "apps/pwa/src/features/vault/presentation/V.tsx";

  it("Objektschlüssel und Typposition zählen nicht; `globalThis.localStorage` zählt", () => {
    const keyOnly = measure(
      treeOf({
        ...CLEAN,
        "apps/pwa/src/features/vault/domain/labels.ts": 'export const LABELS = { fetch: ["Abruf", "Abrufe"] };\n',
      }),
    );
    expect(keyOnly.N6.pwa).toBe(0);
    expect(keyOnly.N19.pwa).toBe(0);

    const globalObject = measure(
      treeOf({
        ...CLEAN,
        [PWA_PRES]: 'export const V = () => globalThis.localStorage?.getItem("k");\n',
      }),
    );
    expect(globalObject.N19.entries).toEqual([PWA_PRES]);

    const annotationOnly = measure(
      treeOf({
        ...CLEAN,
        "apps/pwa/src/features/vault/application/use.ts": "export const use = (): WebSocket | null => null;\n",
      }),
    );
    expect(annotationOnly.N6.pwa).toBe(0);
  });
});

describe("CLI-Modi", () => {
  it("status ist immer 0", () => {
    const code = run(["--status", "--json"], { tree: treeOf(CLEAN), baseTree: treeOf(CLEAN), ...N10_FREE });
    expect(code).toBe(0);
  });

  it("ratchet grün wenn gleich", () => {
    const t = treeOf(CLEAN);
    const code = run([], { tree: t, baseTree: t, ...N10_FREE });
    expect(code).toBe(0);
  });

  it("AC-P123-15: leitet die PWA das Etikett ab, melden Ratsche und note-1 rot; im Hub gehört die Ableitung hin", () => {
    const inPwa = treeOf({ ...CLEAN, "apps/pwa/src/features/overview/domain/stand.ts": "// leitet der Hub ab (`deriveSessionStand`)\nexport const deriveSessionStand = (s) => s;\n" });
    expect(standDerivationHits(inPwa)).toEqual([{ path: "apps/pwa/src/features/overview/domain/stand.ts", line: 2 }]);
    expect(run([], { tree: inPwa, baseTree: inPwa, ...N10_FREE })).toBe(1);
    expect(run(["--note-1"], { tree: inPwa, baseTree: inPwa, ...N10_FREE })).toBe(1);
    const renamed = treeOf({ ...CLEAN, "apps/pwa/src/features/overview/presentation/Row.tsx": "function deriveStandFromFacts(f) {\n  return f;\n}\n" });
    expect(standDerivationHits(renamed)).toEqual([{ path: "apps/pwa/src/features/overview/presentation/Row.tsx", line: 1 }]);
    const inHub = treeOf({ ...CLEAN, "apps/hub/src/features/sessions/presentation/routes.ts": "const stand = deriveSessionStand(facts);\n" });
    expect(standDerivationHits(inHub)).toEqual([]);
    expect(run([], { tree: inHub, baseTree: inHub, ...N10_FREE })).toBe(0);
  });

  it("note-1 rot auf unsauberem Baum", () => {
    const code = run(["--note-1"], {
      tree: treeOf({ ...CLEAN, "apps/hub/src/platform/x.ts": "export {};\n" }),
      ...N10_FREE,
    });
    expect(code).toBe(1);
  });

  // Der Start als Prozess wird an einem kleinen Baum auf der Platte geprüft: Einstieg und Tabelle
  // sind das Thema, nicht die Dauer der Messung des ganzen Arbeitsbaums.
  it("Skript startet und --status druckt Tabelle", () => {
    const root = mkdtempSync(join(tmpdir(), "check-architektur-status-"));
    try {
      for (const [p, text] of Object.entries(CLEAN)) {
        mkdirSync(dirname(join(root, p)), { recursive: true });
        writeFileSync(join(root, p), text);
      }
      execFileSync("git", ["init", "-q", root]);
      const r = spawnSync(process.execPath, [SCRIPT, "--status", "--root", root], {
        cwd: REPO,
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
      });
      expect(r.status).toBe(0);
      expect(r.stdout).toMatch(/N1:/);
      expect(r.stdout).toMatch(/N8:/);
      // T112.118: N19 steht in der Tabelle, mit Hub- und PWA-Anteil
      expect(r.stdout).toMatch(/^\s*[·✓] N19: \d+ \(Hub \d+, PWA \d+\) → 0$/m);
      // T112.148: N21 bis N25 stehen in der Tabelle; N23 und N25 mit Höchstwert
      expect(r.stdout).toMatch(/^\s*[·✓] N21: \d+ \(Hub \d+, PWA \d+\) → 0$/m);
      expect(r.stdout).toMatch(/^\s*[·✓] N25: \d+ → sinkt nie \(höchstens \d+\)$/m);
      expect(r.stdout).toMatch(/^\s*[·✓] N26: \d+ → 0$/m);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("N21 bis N26 — Nachprüfung vom 21.12.2026 (T112.148)", () => {
  const HUB_APP = "apps/hub/src/features/demo/application/run.ts";
  const HUB_DOM = "apps/hub/src/features/demo/domain/d.ts";
  const HUB_PRES = "apps/hub/src/features/demo/presentation/r.ts";
  const OTHER_PRES = "apps/hub/src/features/other/presentation/o.ts";
  const OTHER = {
    "apps/hub/src/features/other/index.ts": "export function createOtherFeature() { return {}; }\n",
    "apps/hub/src/composition/other.ts": "export {};\n",
  };
  const PWA_APP = "apps/pwa/src/features/vault/application/use.ts";
  const PWA_INFRA = "apps/pwa/src/features/vault/infrastructure/api.ts";
  const PWA_PRES = "apps/pwa/src/features/vault/presentation/V.tsx";
  const withFiles = (files) => measure(treeOf({ ...CLEAN, ...files }));
  const only = (problems, id) => problems.filter((p) => p.startsWith(`${id}:`) || p.startsWith(`${id}@`));

  it("N21: Umgebung in application/ und domain/ zählt je Datei, im Hub und in der PWA", () => {
    const m = withFiles({
      ...OTHER,
      [HUB_APP]: "export const home = () => process.env.HOME;\nexport const path = () => process.env.PATH;\n",
      [HUB_DOM]: "export const x = () => process.env['X'];\n",
      "apps/hub/src/features/other/application/o.ts": 'import { env } from "node:process";\nexport const e = () => env.PATH;\n',
      [PWA_APP]: "export const base = () => import.meta.env.BASE_URL;\n",
      "apps/hub/src/features/demo/infrastructure/i.ts": "export const home = () => process.env.HOME ?? '';\n",
      "apps/hub/src/composition/demo.ts": "export const wireDemo = () => ({ env: process.env });\n",
    });
    expect(m.N21.value).toBe(4);
    expect(m.N21.hub).toBe(3);
    expect(m.N21.pwa).toBe(1);
    expect(m.N21.entries).toEqual([HUB_APP, HUB_DOM, "apps/hub/src/features/other/application/o.ts", PWA_APP]);
    expect(atTarget(m.N21)).toBe(false);
    expect(metricProblems(m, "N21", "hub/demo")).toEqual(["N21@hub/demo: Ist=2 (Hub 2, PWA 0) Ziel=0"]);
    expect(metricProblems(m, "N21", "pwa/vault")).toEqual(["N21@pwa/vault: Ist=1 (Hub 0, PWA 1) Ziel=0"]);
    expect(metricProblems(m, "N21", "hub/vault")).toEqual([]);
    expect(only(note1Problems(m), "N21")).toEqual(["N21: Ist=4 (Hub 3, PWA 1) Ziel=0"]);

    const clean = withFiles({
      [HUB_APP]: '// process.env steht nur im Kommentar\nconst text = "process.env";\nexport const home = (config: { env: Record<string, string> }) => config.env.HOME;\n',
    });
    expect(clean.N21.value).toBe(0);
    expect(atTarget(clean.N21)).toBe(true);
    expect(ratchetProblems(m, clean).filter((p) => p.startsWith("N21"))).toEqual([
      "N21: 4 neue Einträge (z. B. apps/hub/src/features/demo/application/run.ts, apps/hub/src/features/demo/domain/d.ts, apps/hub/src/features/other/application/o.ts)",
      "N21: 4 > 0 auf Basis",
    ]);
    expect(ratchetProblems(clean, m).filter((p) => p.startsWith("N21"))).toEqual([]);
  });

  it("N22: Klasse ohne App-Rahmen, Modul-let und Modulspeicher in Hub-presentation/ zählen; Error, Transport und closure-Zustand nicht", () => {
    const m = withFiles({
      ...OTHER,
      [HUB_PRES]: "const cache = new Map<string, number>();\nlet ready = false;\nexport class Service { constructor(io: Io) { this.io = io; } }\nexport const make = () => class Cache { run() {} };\nexport function reset() { cache.clear(); ready = true; }\nexport class Failure extends Error {}\nexport class Transport { constructor(app: FastifyInstance) { void app; } }\n",
      [OTHER_PRES]: "export function register() { let plans = 0; return () => { plans += 1; return plans; }; }\n",
    });
    expect(m.N22.value).toBe(4);
    expect(m.N22.entries).toEqual([
      `${HUB_PRES} Klasse - Service`,
      `${HUB_PRES} Klasse make Cache`,
      `${HUB_PRES} Modulspeicher reset cache.clear`,
      `${HUB_PRES} Modulvariable - ready`,
    ]);
    expect(atTarget(m.N22)).toBe(false);
    expect(metricProblems(m, "N22", "hub/other")).toEqual([]);
    expect(metricProblems(m, "N22", "hub/demo")).toEqual(["N22@hub/demo: Ist=4 Ziel=0"]);
    expect(only(note1Problems(m), "N22")).toEqual(["N22: Ist=4 Ziel=0"]);
    const clean = withFiles({});
    expect(ratchetProblems(m, clean).filter((p) => p.startsWith("N22"))).toEqual([
      "N22: 4 neue Einträge (z. B. apps/hub/src/features/demo/presentation/r.ts Klasse - Service, apps/hub/src/features/demo/presentation/r.ts Klasse make Cache, apps/hub/src/features/demo/presentation/r.ts Modulspeicher reset cache.clear)",
      "N22: 4 > 0 auf Basis",
    ]);
    expect(ratchetProblems(clean, m).filter((p) => p.startsWith("N22"))).toEqual([]);
  });

  it("N23: I/O in Hub-presentation/ ist eine Liste mit Höchstwert — am Ziel bis dahin, Klinke gegen neue Einträge", () => {
    const port = 'import type { SearchIo } from "../application/ports.ts";\n';
    const m = withFiles({
      ...OTHER,
      [HUB_PRES]: port + 'export async function r(io: SearchIo, app: FastifyInstance) {\n  await fetch("https://x");\n  await app.inject({ method: "GET", url: "/a" });\n  return io.fetch("x");\n}\n',
      [OTHER_PRES]: 'export const open = () => new WebSocket("wss://x");\nexport const env = () => process.env.HOME;\n',
    });
    expect(m.N23.value).toBe(5);
    expect(m.N23.entries).toEqual([
      `${HUB_PRES} Io-Port - SearchIo`,
      `${HUB_PRES} Selbstaufruf r app.inject`,
      `${HUB_PRES} fetch r fetch`,
      `${OTHER_PRES} Umgebung env process.env`,
      `${OTHER_PRES} WebSocket open WebSocket`,
    ]);
    expect(atTarget(m.N23)).toBe(true);
    expect(note1Problems(m).some((p) => p.startsWith("N23:"))).toBe(false);
    expect(metricProblems(m, "N23", "hub/other")).toEqual([]);
    const base = withFiles({ [HUB_PRES]: port });
    expect(ratchetProblems(m, base).filter((p) => p.startsWith("N23"))).toEqual([
      `N23: 4 neue Einträge (z. B. ${HUB_PRES} Selbstaufruf r app.inject, ${HUB_PRES} fetch r fetch, ${OTHER_PRES} Umgebung env process.env)`,
      "N23: 5 > 1 auf Basis",
    ]);
    // Weniger ist immer in Ordnung; über dem Höchstwert ist note-1 rot.
    expect(ratchetProblems(base, m).filter((p) => p.startsWith("N23"))).toEqual([]);
    expect(only(note1Problems({ ...base, N23: { id: "N23", value: 31, entries: [] } }), "N23")).toEqual(["N23: Ist=31 Ziel=sinkt nie (höchstens 30)"]);
  });

  it("N24: Typ-Umgehungen an den PWA-Nähten (app/ und presentation/) zählen; infrastructure und `as <Typ>` nicht", () => {
    const m = withFiles({
      [PWA_PRES]: "export const V = (p: P) => <div style={s as never} onClick={p.onClick as never} />;\n",
      "apps/pwa/src/app/audio.ts": "export const a = new AudioContext() as unknown as AudioLike;\n",
      [PWA_INFRA]: "export const w = window as unknown as { speech?: unknown };\nexport const api = {};\n",
      [PWA_APP]: "export const use = <T,>(v: T) => v as T;\n",
    });
    expect(m.N24.value).toBe(3);
    expect(m.N24.entries).toEqual([
      "apps/pwa/src/app/audio.ts Typumgehung a unknown",
      `${PWA_PRES} Typumgehung V never`,
      `${PWA_PRES} Typumgehung V never`,
    ]);
    expect(atTarget(m.N24)).toBe(false);
    expect(metricProblems(m, "N24", "pwa/vault")).toEqual(["N24@pwa/vault: Ist=2 Ziel=0"]);
    expect(only(note1Problems(m), "N24")).toEqual(["N24: Ist=3 Ziel=0"]);
    const clean = withFiles({ [PWA_PRES]: "export const V = (p: P) => <div style={s} onClick={p.onClick} />;\n" });
    expect(clean.N24.value).toBe(0);
    expect(ratchetProblems(m, clean).filter((p) => p.startsWith("N24"))).toEqual([
      "N24: 3 neue Einträge (z. B. apps/pwa/src/app/audio.ts Typumgehung a unknown, apps/pwa/src/features/vault/presentation/V.tsx Typumgehung V never, apps/pwa/src/features/vault/presentation/V.tsx Typumgehung V never)",
      "N24: 3 > 0 auf Basis",
    ]);
  });

  it("N25: Client-Aufrufe in PWA-presentation/ zählen je Aufruf und je Feature; Höchstwert statt 0", () => {
    const m = withFiles({
      [PWA_PRES]: "export const V = () => {\n  const { api } = useVaultFrame();\n  const client = api.forHost(1);\n  api.load();\n  client.save(1);\n  void hooks.load();\n};\n",
      "apps/pwa/src/features/other/presentation/O.tsx": "export const O = (api: Api) => api.ping();\n",
      "apps/pwa/src/features/other/index.ts": "export function createOtherFeature() { return {}; }\n",
      [PWA_APP]: "export const use = (api: Api) => api.load();\n",
    });
    expect(m.N25.value).toBe(4);
    expect(m.N25.entries).toEqual([
      { path: "apps/pwa/src/features/vault/presentation", count: 3 },
      { path: "apps/pwa/src/features/other/presentation", count: 1 },
    ]);
    expect(atTarget(m.N25)).toBe(true);
    expect(metricProblems(m, "N25", "pwa/vault")).toEqual([]);
    expect(only(note1Problems(m), "N25")).toEqual([]);
    const base = withFiles({});
    expect(ratchetProblems(m, base).filter((p) => p.startsWith("N25"))).toEqual(["N25: 4 > 0 auf Basis"]);
    expect(ratchetProblems(base, m).filter((p) => p.startsWith("N25"))).toEqual([]);
    expect(only(note1Problems({ ...base, N25: { id: "N25", value: 10, entries: [] } }), "N25")).toEqual(["N25: Ist=10 Ziel=sinkt nie (höchstens 9)"]);
  });

  it("N25: await, then und catch in PWA-presentation/ zählen, in application/ nicht", () => {
    const m = withFiles({
      [PWA_PRES]: "export const V = () => {\n  const load = async () => { await fetchIt(); };\n  void p.then(() => 1).catch(() => 2);\n};\n",
      "apps/pwa/src/features/vault/application/use-v.ts": "export const useV = () => { void p.then(() => 1); };\n",
    });
    expect(m.N25.value).toBe(3);
  });

  it("N26: das globale fetch als Wert in Hub-Features zählt je Funktion — nicht Aufruf, Typ, Eigenschaft oder lokale Bindung; Ziel 0", () => {
    const OTHER_PRES_FILE = "apps/hub/src/features/other/presentation/o.ts";
    const m = withFiles({
      ...OTHER,
      [OTHER_PRES_FILE]: "export const r = (cfg: { fetch?: typeof fetch }) => (cfg.fetch ?? fetch)('/a');\n",
      [HUB_APP]: [
        "export const a = (cfg: { fetch?: typeof fetch }) => (cfg.fetch ?? fetch)('/a');",
        "export const b = () => { const doFetch = cfg.fetch ?? fetch; return doFetch; };",
        "export const c = () => ({ fetch });",
        "export const d = (fetch: typeof globalThis.fetch) => wrap(fetch);",
        "export const e = () => fetch('/direct');",
        "const cfg = { fetch: undefined as typeof fetch | undefined };",
      ].join("\n"),
      "apps/hub/src/features/other/application/o.ts": 'import { fetch } from "./io.ts";\nexport const local = () => wrap(fetch);\n',
      "apps/hub/src/features/other/infrastructure/i.ts": "export const f = () => { const g = fetch; return g; };\n",
      [PWA_APP]: "export const use = () => { const g = fetch; return g; };\n",
    });
    expect(m.N26.value).toBe(4);
    expect(m.N26.entries).toEqual([
      `${HUB_APP} fetch-Wert a fetch`,
      `${HUB_APP} fetch-Wert b fetch`,
      `${HUB_APP} fetch-Wert c fetch`,
      `${OTHER_PRES_FILE} fetch-Wert r fetch`,
    ]);
    expect(atTarget(m.N26)).toBe(false);
    expect(metricProblems(m, "N26", "hub/demo")).toEqual(["N26@hub/demo: Ist=3 Ziel=0"]);
    expect(metricProblems(m, "N26", "hub/other")).toEqual(["N26@hub/other: Ist=1 Ziel=0"]);
    expect(metricProblems(m, "N26", "pwa/vault")).toEqual([]);
    expect(only(note1Problems(m), "N26")).toEqual(["N26: Ist=4 Ziel=0"]);
    const base = withFiles({});
    expect(atTarget(base.N26)).toBe(true);
    expect(only(note1Problems(base), "N26")).toEqual([]);
    expect(ratchetProblems(m, base).filter((p) => p.startsWith("N26"))).toEqual([
      `N26: 4 neue Einträge (z. B. ${HUB_APP} fetch-Wert a fetch, ${HUB_APP} fetch-Wert b fetch, ${HUB_APP} fetch-Wert c fetch)`,
      "N26: 4 > 0 auf Basis",
    ]);
    expect(ratchetProblems(base, m).filter((p) => p.startsWith("N26"))).toEqual([]);
  });

  it("parseArgs nimmt N21 bis N26 an und weist N27 ab; --note-1 --json und --metric N25 führen sie", () => {
    for (const id of ["N21", "N22", "N23", "N24", "N25", "N26"]) {
      expect(parseArgs(["--metric", id]), id).toMatchObject({ mode: "metric", metric: id });
    }
    expect(parseArgs(["--metric", "N27"]).error).toMatch(/ungültig/);

    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let codes;
    try {
      codes = [
        run(["--note-1", "--json"], { tree: treeOf(CLEAN), n10: { value: 0, entries: [] } }),
        run(["--metric", "N25", "--json"], { tree: treeOf(CLEAN), n10: { value: 0, entries: [] } }),
      ];
    } finally {
      error.mockRestore();
    }
    const lines = log.mock.calls.map((c) => String(c[0]));
    log.mockRestore();
    expect(codes).toEqual([0, 0]);
    for (const id of ["N21", "N22", "N23", "N24", "N25", "N26"]) {
      expect(JSON.parse(lines[0]).metrics[id], id).toMatchObject({ id });
    }
    expect(JSON.parse(lines[1])).toMatchObject({ ok: true, metric: "N25" });
  });
});
