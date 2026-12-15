/**
 * EPIC-P112 T112.1 — Fixture-Test je Messgröße und Modus für check:architektur.
 * Jede Messgröße hat einen Stand, der rot ist, bevor die Zählung stimmt, und
 * den reparierten Stand, der den Zielwert trifft.
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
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
  treeOf,
} from "./check-architektur.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const SCRIPT = join(REPO, "scripts", "check-architektur.mjs");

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

describe("CLI-Modi", () => {
  it("status ist immer 0", () => {
    const code = run(["--status", "--json"], { tree: treeOf(CLEAN), baseTree: measure(treeOf(CLEAN)) });
    expect(code).toBe(0);
  });

  it("ratchet grün wenn gleich", () => {
    const t = treeOf(CLEAN);
    const code = run([], { tree: t, baseTree: measure(t) });
    expect(code).toBe(0);
  });

  it("note-1 rot auf unsauberem Baum", () => {
    const code = run(["--note-1"], {
      tree: treeOf({ ...CLEAN, "apps/hub/src/platform/x.ts": "export {};\n" }),
    });
    expect(code).toBe(1);
  });

  it("Skript startet und --status druckt Tabelle", () => {
    const r = spawnSync(process.execPath, [SCRIPT, "--status"], {
      cwd: REPO,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/N1:/);
    expect(r.stdout).toMatch(/N8:/);
  });
});
