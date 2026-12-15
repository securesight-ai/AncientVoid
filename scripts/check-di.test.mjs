/**
 * EPIC-P101 T101.33 — check:di (D4, D5, D9) + Wiring.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  FACTORY_RE,
  LATE_INJECT_RE,
  checkD4InSource,
  checkD5InSource,
  checkD9ForModule,
  checkDi,
  listDisabledModules,
  listFeatureIndexFiles,
  unusedDepsFieldsInSource,
} from "./check-di.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempRoot() {
  const root = mkdtempSync(join(tmpdir(), "check-di-"));
  dirs.push(root);
  return root;
}

/**
 * @param {string} root
 * @param {string} rel
 * @param {string} body
 */
function write(root, rel, body) {
  const abs = join(root, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, body);
  return abs;
}

describe("patterns", () => {
  it("FACTORY_RE matches createSessionsFeature", () => {
    expect(FACTORY_RE.test("createSessionsFeature")).toBe(true);
    expect(FACTORY_RE.test("createVaultFeature")).toBe(true);
    expect(FACTORY_RE.test("createFeature")).toBe(false);
    expect(FACTORY_RE.test("makeSessionsFeature")).toBe(false);
  });

  it("LATE_INJECT_RE matches enable/inject/setDeps, not injectHead alone via set*", () => {
    expect(LATE_INJECT_RE.test("enableToolPermissions")).toBe(true);
    expect(LATE_INJECT_RE.test("injectDeps")).toBe(true);
    expect(LATE_INJECT_RE.test("setSessionDeps")).toBe(true);
    expect(LATE_INJECT_RE.test("setDeps")).toBe(true);
    expect(LATE_INJECT_RE.test("enable")).toBe(false);
    expect(LATE_INJECT_RE.test("onNotification")).toBe(false);
  });
});

describe("D4", () => {
  it("ROT ohne Fabrik", () => {
    const v = checkD4InSource("index.ts", `export const alphaApi = "x";\n`);
    expect(v.some((x) => x.rule === "D4")).toBe(true);
  });

  it("ROT bei optionalen Deps-Feldern", () => {
    const src = `
export interface AlphaDeps { repo?: string; clock: number }
export function createAlphaFeature(deps: AlphaDeps) { return deps; }
`;
    const v = checkD4InSource("index.ts", src);
    expect(v.some((x) => /optional/.test(x.detail))).toBe(true);
  });

  it("ROT bei | undefined", () => {
    const src = `
export type AlphaDeps = { repo: string | undefined }
export function createAlphaFeature(deps: AlphaDeps) { return deps; }
`;
    const v = checkD4InSource("index.ts", src);
    expect(v.some((x) => /undefined/.test(x.detail))).toBe(true);
  });

  it("ROT bei falscher Parameterzahl", () => {
    const src = `
export type AlphaDeps = { repo: string }
export function createAlphaFeature(deps: AlphaDeps, extra: number) { return deps; }
`;
    const v = checkD4InSource("index.ts", src);
    expect(v.some((x) => /genau einen Parameter/.test(x.detail))).toBe(true);
  });

  it("OK mit Pflicht-Deps", () => {
    const src = `
export interface AlphaDeps { repo: string; clock: number }
export function createAlphaFeature(deps: AlphaDeps) { return deps; }
`;
    expect(checkD4InSource("index.ts", src)).toEqual([]);
  });
});

describe("D4b (T112.6)", () => {
  it("ROT wenn Deps-Feld in der Fabrik nicht gelesen wird", () => {
    const src = `
export interface AlphaDeps { repo: string; clock: number }
export function createAlphaFeature(deps: AlphaDeps) { return { repo: deps.repo }; }
`;
    const u = unusedDepsFieldsInSource("apps/hub/src/features/alpha/index.ts", src);
    expect(u.some((x) => x.field === "clock")).toBe(true);
    expect(u.some((x) => x.field === "repo")).toBe(false);
  });

  it("OK wenn alle Felder gelesen oder destrukturiert werden", () => {
    const src = `
export interface AlphaDeps { repo: string; clock: number }
export function createAlphaFeature(deps: AlphaDeps) {
  const { clock } = deps;
  void deps.repo;
  return { clock };
}
`;
    expect(unusedDepsFieldsInSource("index.ts", src)).toEqual([]);
  });

  it("Produkt: N10 am Ziel (0), check:di bleibt grün", () => {
    const r = checkDi({ root: REPO });
    expect(r.ok).toBe(true);
    expect(r.n10.value).toBe(r.unusedDeps.length);
    // T112.58: alle create*Feature-Deps-Felder werden gelesen; Baseline leer.
    expect(r.unusedDeps.length).toBe(0);
  });
});

describe("D5", () => {
  it("ROT bei enableToolPermissions", () => {
    const src = `
export class S {
  enableToolPermissions(gate: unknown) { return gate; }
}
`;
    expect(checkD5InSource("f.ts", src).some((x) => x.rule === "D5")).toBe(true);
  });

  it("OK ohne Nachinjektion", () => {
    const src = `export class S { start() {} }\n`;
    expect(checkD5InSource("f.ts", src)).toEqual([]);
  });
});

describe("D9", () => {
  it("ROT ohne Test mit „nicht eingerichtet“", () => {
    const root = tempRoot();
    const mod = write(root, "apps/hub/src/composition/disabled/silent.ts", "export const x = 1;\n");
    write(root, "apps/hub/test/noop.test.ts", "expect(1).toBe(1);\n");
    const hit = checkD9ForModule(root, mod, [join(root, "apps/hub/test/noop.test.ts")]);
    expect(hit?.rule).toBe("D9");
  });

  it("OK mit lautem Test", () => {
    const root = tempRoot();
    const mod = write(root, "apps/hub/src/composition/disabled/loud.ts", "export const x = 1;\n");
    const test = write(
      root,
      "apps/hub/test/loud.test.ts",
      `import { x } from "../src/composition/disabled/loud.ts";\nit("nicht eingerichtet", () => { expect(x).toBeTruthy(); });\n`,
    );
    expect(checkD9ForModule(root, mod, [test])).toBeNull();
  });
});

describe("checkDi integration", () => {
  it("grün ohne features/ und ohne disabled/", () => {
    const root = tempRoot();
    mkdirSync(join(root, "apps", "hub", "src"), { recursive: true });
    const r = checkDi({ root });
    expect(r.ok).toBe(true);
  });

  it("erkennt Fixture-Verstöße D4/D5/D9 unter test/fixtures/arch", () => {
    const fixtureRoot = join(REPO, "test/fixtures/arch");
    const r = checkDi({ root: fixtureRoot });
    expect(r.ok).toBe(false);
    const rules = new Set(r.violations.map((v) => v.rule));
    expect(rules.has("D4")).toBe(true);
    expect(rules.has("D5")).toBe(true);
    expect(rules.has("D9")).toBe(true);
  });

  it("Produktbaum: vault Hub+PWA und sessions Hub erfüllen D4; disabled/unavailable (T101.34) D9 OK", () => {
    const r = checkDi({ root: REPO });
    expect(r.ok).toBe(true);
    // Mindestmenge statt genauer Liste: Jeder P106-Umzug fügt ein Feature mit index.ts hinzu
    // (Befund 4 in #819). D4 prüft checkDi für jedes gefundene Feature — r.ok oben deckt das ab.
    expect(listFeatureIndexFiles(REPO)).toEqual(
      expect.arrayContaining([
        join(REPO, "apps/hub/src/features/sessions/index.ts"),
        join(REPO, "apps/hub/src/features/vault/index.ts"),
        join(REPO, "apps/pwa/src/features/vault/index.ts"),
      ]),
    );
    expect(listDisabledModules(REPO)).toEqual([
      join(REPO, "apps/hub/src/composition/disabled/unavailable-routes.ts"),
      join(REPO, "apps/hub/src/composition/disabled/unavailable.ts"),
    ]);
  });
});

describe("wiring (T101.33)", () => {
  it("package.json / gate / pre-push / ci-repro kennen check:di", () => {
    const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8"));
    expect(pkg.scripts["check:di"]).toMatch(/check-di\.mjs/);
    expect(pkg.scripts.gate).toMatch(/check:di/);
    const prePush = readFileSync(join(REPO, ".githooks/pre-push"), "utf8");
    expect(prePush).toMatch(/check:di/);
    const ciRepro = readFileSync(join(REPO, "scripts/ci-repro.sh"), "utf8");
    expect(ciRepro).toMatch(/check:di/);
  });
});
