/**
 * EPIC-P101 T101.6 — editor Grenzregeln: boundaries spike + restricted-imports
 * fallback from the shared rule table; eslint-disable for those rules rejected.
 */
import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";
import {
  P101_BOUNDARY_RULE_NAMES,
  buildBoundariesFlatConfig,
  buildRestrictedImportFlatConfigs,
} from "../eslint.arch-rules.mjs";
import {
  checkEslintDisableArch,
  findForbiddenDisables,
} from "./check-eslint-disable-arch.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtureRoot = join(root, "test/fixtures/arch");

const FIXTURE_FILES = [
  "apps/hub/src/features/alpha/domain/leak.ts",
  "apps/hub/src/features/alpha/domain/cross.ts",
  "apps/hub/src/features/alpha/application/use-case.ts",
  "apps/hub/src/features/alpha/presentation/view.ts",
  "apps/hub/src/features/alpha/application/container.ts",
  "apps/hub/src/other/wire-bad.ts",
  "apps/hub/src/features/alpha/application/knows-root.ts",
  "apps/pwa/src/features/alpha/domain/cross.ts",
  "apps/pwa/src/features/alpha/application/shared-bad.ts",
  "apps/pwa/src/features/alpha/presentation/page.ts",
].map((p) => join(fixtureRoot, p));

/**
 * @param {object[]} overrideConfig
 * @param {string[]} files
 */
async function lintWith(overrideConfig, files) {
  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    overrideConfig,
  });
  return eslint.lintFiles(files);
}

/**
 * @param {import("eslint").ESLint.LintResult[]} results
 * @returns {Set<string>}
 */
function messagesOf(results) {
  const set = new Set();
  for (const r of results) {
    for (const m of r.messages) {
      const first = (m.message ?? "").split("\n")[0];
      set.add(first);
      for (const name of P101_BOUNDARY_RULE_NAMES) {
        if (first.includes(name)) set.add(name);
      }
    }
  }
  return set;
}

describe("P101 editor arch rules (T101.6)", () => {
  it("rule table lists every P101 Grenzregel", () => {
    const src = readFileSync(join(root, "eslint.arch-rules.mjs"), "utf8");
    for (const name of P101_BOUNDARY_RULE_NAMES) {
      expect(src, name).toContain(name);
    }
    expect(src).toContain("eslint-plugin-boundaries");
    expect(src).toContain("no-restricted-imports");
  });

  it("wires boundaries + disable-check into lint/package scripts", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.devDependencies["eslint-plugin-boundaries"]).toBeTruthy();
    expect(pkg.scripts["check:eslint-disable-arch"]).toMatch(/check-eslint-disable-arch/);
    expect(pkg.scripts.lint).toMatch(/check:eslint-disable-arch/);
    const eslintCfg = readFileSync(join(root, "eslint.config.mjs"), "utf8");
    expect(eslintCfg).toMatch(/buildArchEslintConfigs/);
    expect(eslintCfg).toMatch(/test\/fixtures\/arch/);
  });

  it("boundaries (ESLint 10 Flat Config) fires Schicht-/Feature-/DI-Regeln on fixtures", async () => {
    const config = [
      buildBoundariesFlatConfig({
        files: ["test/fixtures/arch/**/*.{ts,tsx}"],
        include: ["**/test/fixtures/arch/**"],
      }),
    ];
    const results = await lintWith(config, FIXTURE_FILES);
    const hit = messagesOf(results);
    for (const name of [
      "domain-rein",
      "application-ohne-infra",
      "presentation-ohne-infra",
      "features-isoliert",
      "features-nicht-in-app",
      "composition-nur-aus-main",
      "keine-di-container",
      "shared-nur-ausnahmeliste",
    ]) {
      expect(hit.has(name), `boundaries missing ${name}`).toBe(true);
    }
  });

  it("no-restricted-imports fallback from the same table covers layer + verdrahtung", async () => {
    const configs = buildRestrictedImportFlatConfigs().map((block) => ({
      ...block,
      // Rewrite files globs so fixture paths under test/fixtures/arch match.
      files: (block.files ?? []).map((g) =>
        typeof g === "string" ? g.replace(/^\*\*\/apps\//, "**/test/fixtures/arch/apps/").replace(/^apps\//, "test/fixtures/arch/apps/") : g,
      ),
      ignores: (block.ignores ?? []).map((g) =>
        typeof g === "string" ? g.replace(/^apps\//, "test/fixtures/arch/apps/") : g,
      ),
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { projectService: false, ecmaVersion: 2023, sourceType: "module" },
      },
    }));
    const results = await lintWith(configs, FIXTURE_FILES);
    const hit = messagesOf(results);
    for (const name of [
      "domain-rein",
      "application-ohne-infra",
      "presentation-ohne-infra",
      "features-isoliert",
      "keine-di-container",
      "composition-nur-aus-main",
      "shared-nur-ausnahmeliste",
      "verdrahtung-nur-in-composition",
    ]) {
      expect(hit.has(name), `restricted-imports missing ${name}`).toBe(true);
    }
  });

  it("findForbiddenDisables rejects boundary and P101-named disables", () => {
    const archPath = "apps/hub/src/features/vault/domain/model.ts";
    expect(
      findForbiddenDisables("// eslint-disable-next-line boundaries/dependencies", archPath),
    ).toHaveLength(1);
    expect(
      findForbiddenDisables("// eslint-disable-next-line domain-rein — temp", archPath),
    ).toHaveLength(1);
    expect(
      findForbiddenDisables("// eslint-disable-next-line no-restricted-imports", archPath),
    ).toHaveLength(1);
    expect(
      findForbiddenDisables("// eslint-disable-next-line no-console", archPath),
    ).toHaveLength(0);
    expect(
      findForbiddenDisables("// eslint-disable-next-line no-restricted-imports", "scripts/foo.mjs"),
    ).toHaveLength(0);
  });

  it("check:eslint-disable-arch fails on a planted disable and passes the repo", () => {
    const tmp = mkdtempSync(join(tmpdir(), "p101-eslint-disable-"));
    try {
      const badDir = join(tmp, "apps/hub/src/features/alpha/domain");
      mkdirSync(badDir, { recursive: true });
      writeFileSync(
        join(badDir, "leak.ts"),
        "// eslint-disable-next-line boundaries/dependencies\nexport const x = 1;\n",
      );
      const planted = checkEslintDisableArch({ root: tmp });
      expect(planted.ok).toBe(false);
      expect(planted.violations.some((v) => v.snippet.includes("boundaries/dependencies"))).toBe(true);

      const repo = checkEslintDisableArch({ root });
      expect(repo.ok, repo.detail).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
