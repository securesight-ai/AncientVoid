/**
 * EPIC-P101 T101.3 — each Feature-Schichten rule has an intentional fixture
 * violation under test/fixtures/arch/. depcruise must report every rule name.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtureRoot = join(root, "test/fixtures/arch");
const fixtureApps = join(fixtureRoot, "apps");
const stubPkg = join(fixtureRoot, "node_modules", "tsyringe");
const requireFromRoot = createRequire(join(root, "package.json"));

const P101_RULES = [
  "domain-rein",
  "application-ohne-infra",
  "application-ohne-io",
  "presentation-ohne-infra",
  "presentation-ohne-io",
  "features-isoliert",
  "verdrahtung-nur-in-composition",
  "composition-nur-aus-main",
  "keine-di-container",
  "features-nicht-in-app",
  "shared-nur-ausnahmeliste",
];

function depcruiseBin() {
  const candidates = [
    () => requireFromRoot.resolve("dependency-cruiser/bin/dependency-cruiser.mjs"),
    () => join(root, "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs"),
    () => join(root, "../../../node_modules/dependency-cruiser/bin/dependency-cruiser.mjs"),
  ];
  for (const get of candidates) {
    try {
      const p = get();
      readFileSync(p);
      return p;
    } catch {
      /* next */
    }
  }
  throw new Error("dependency-cruiser binary not found");
}

function cruiseFixtures() {
  const raw = execFileSync(
    process.execPath,
    [depcruiseBin(), fixtureApps, "--config", join(root, ".dependency-cruiser.cjs"), "-T", "json"],
    { cwd: root, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 },
  );
  return JSON.parse(raw);
}

describe("P101 arch rules (T101.3)", () => {
  beforeAll(() => {
    // tsyringe is not a product dependency; stub so keine-di-container resolves.
    mkdirSync(stubPkg, { recursive: true });
    writeFileSync(join(stubPkg, "index.js"), "export const container = {};\n");
    writeFileSync(join(stubPkg, "package.json"), JSON.stringify({ name: "tsyringe", type: "module", main: "index.js" }));
  });

  afterAll(() => {
    rmSync(join(fixtureRoot, "node_modules"), { recursive: true, force: true });
  });

  it("lists every Schicht-/DI-Regel in .dependency-cruiser.cjs", () => {
    const src = readFileSync(join(root, ".dependency-cruiser.cjs"), "utf8");
    for (const name of P101_RULES) {
      expect(src, name).toContain(`name: "${name}"`);
    }
    expect(src).toContain("tsPreCompilationDeps: true");
    expect(src).toMatch(/\.shared-allowlist\.json/);
  });

  it("check:arch ignores known baseline and gate runs the ratchet (T101.4)", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.scripts["check:arch"]).toMatch(/--ignore-known/);
    expect(pkg.scripts["check:arch-baseline"]).toMatch(/--baseline/);
    expect(pkg.scripts["check:arch-ratchet"]).toMatch(/check-arch-ratchet\.mjs/);
    expect(pkg.scripts.gate).toMatch(/check:arch-ratchet/);
    const baseline = JSON.parse(
      readFileSync(join(root, ".dependency-cruiser-known-violations.json"), "utf8"),
    );
    expect(Array.isArray(baseline)).toBe(true);
    // T101.4 fror 528 bekannte Verstöße ein (daher damals > 0). T112.104 löst den Rest auf
    // (alle waren shared/ der PWA): Die Liste ist leer und bleibt es — wie `scopes.hub`
    // unten ist die Zielzahl festgenagelt; die Sperrklinke meldet jeden neuen Eintrag.
    expect(baseline.length).toBe(0);
  });

  it("check:feature-cycles is wired and freezes PWA max SCC at most 26 (T101.5)", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.scripts["check:feature-cycles"]).toMatch(/check-feature-cycles\.mjs/);
    expect(pkg.scripts.gate).toMatch(/check:feature-cycles/);
    const baseline = JSON.parse(
      readFileSync(join(root, ".feature-cycles-baseline.json"), "utf8"),
    );
    expect(baseline.scopes.pwa).toBeLessThanOrEqual(26);
    expect(baseline.scopes.hub).toBe(0);
    expect(baseline.scopes.core).toBe(0);
  });

  it("editor Grenzregeln: boundaries + disable-check (T101.6)", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.devDependencies["eslint-plugin-boundaries"]).toBeTruthy();
    expect(pkg.scripts["check:eslint-disable-arch"]).toMatch(/check-eslint-disable-arch/);
    expect(pkg.scripts.lint).toMatch(/check:eslint-disable-arch/);
  });

  it("pre-push runs check:arch; max-lines Ausnahmeliste + gate (T101.7)", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.scripts["check:max-lines"]).toMatch(/check-max-lines\.mjs/);
    expect(pkg.scripts.gate).toMatch(/check:max-lines/);
    const prePush = readFileSync(join(root, ".githooks/pre-push"), "utf8");
    expect(prePush).toMatch(/check:arch/);
    const exceptions = JSON.parse(
      readFileSync(join(root, ".max-lines-exceptions.json"), "utf8"),
    );
    expect(Array.isArray(exceptions)).toBe(true);
    // T112.110: alle Ausnahmen sind aufgelöst; die Liste bleibt leer, die Sperrklinke meldet jeden neuen Eintrag.
    expect(exceptions.length).toBe(0);
  });

  it("check:di is wired into gate and pre-push (T101.33)", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.scripts["check:di"]).toMatch(/check-di\.mjs/);
    expect(pkg.scripts.gate).toMatch(/check:di/);
    const prePush = readFileSync(join(root, ".githooks/pre-push"), "utf8");
    expect(prePush).toMatch(/check:di/);
    const eslintArch = readFileSync(join(root, "eslint.arch-rules.mjs"), "utf8");
    expect(eslintArch).toMatch(/buildDiEslintConfigs/);
    expect(eslintArch).toMatch(/no-restricted-syntax/);
    expect(eslintArch).toMatch(/DI_MAX_LINES/);
  });

  it("fires each rule against intentional fixtures", () => {
    const report = cruiseFixtures();
    const hit = new Set((report.summary?.violations ?? []).map((v) => v.rule.name));
    for (const name of P101_RULES) {
      expect(hit.has(name), `expected fixture violation for ${name}`).toBe(true);
    }
  });

  it("D3: nur die Einstiegspunkte (main.ts, index.ts, hubctl cli.ts) importieren composition/", () => {
    const report = cruiseFixtures();
    const d3 = (report.summary?.violations ?? [])
      .filter((v) => v.rule.name === "composition-nur-aus-main")
      .map((v) => v.from.replace(/^.*test\/fixtures\/arch\//, ""));
    expect(d3).not.toContain("apps/hub/src/index.ts");
    expect(d3).not.toContain("apps/hubctl/src/cli.ts");
    expect(d3).not.toContain("apps/hub/src/main.ts");
    expect(d3).toContain("apps/hub/src/other/compose-bad.ts");
    expect(d3).toContain("apps/hubctl/src/other-command.ts");
  });

  it("allows shared paths from the decided allowlist fallback", () => {
    const report = cruiseFixtures();
    const sharedHits = (report.summary?.violations ?? []).filter(
      (v) => v.rule.name === "shared-nur-ausnahmeliste",
    );
    expect(sharedHits.some((v) => /shared\/secrets\//.test(v.to))).toBe(true);
    expect(sharedHits.some((v) => /shared\/clipboard\//.test(v.to))).toBe(true);
    expect(sharedHits.some((v) => /shared\/logging\//.test(v.to))).toBe(false);
    expect(sharedHits.some((v) => /shared\/ui\//.test(v.to))).toBe(false);
  });
});
