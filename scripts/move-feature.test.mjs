/**
 * EPIC-P101 T101.8 — Umzugs-Codemod: dry-run, Import-Rewrite, Idempotenz.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildRemap,
  collectRelativeImportLiterals,
  expandFileMoves,
  isRewriteScope,
  joinRel,
  mapTarget,
  parseMapping,
  rewriteSourceImports,
  runMoveFeature,
  toImportSpecifier,
} from "./move-feature.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempRoot() {
  const root = mkdtempSync(join(tmpdir(), "move-feature-"));
  dirs.push(root);
  return root;
}

/** @param {string} root @param {string} rel @param {string} body */
function write(root, rel, body) {
  const path = join(root, rel);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
}

function initGit(root) {
  execFileSync("git", ["init"], { cwd: root, stdio: "pipe" });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root, stdio: "pipe" });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: root, stdio: "pipe" });
  execFileSync("git", ["add", "-A"], { cwd: root, stdio: "pipe" });
  execFileSync("git", ["commit", "-m", "init"], { cwd: root, stdio: "pipe" });
}

describe("parseMapping / Pfadhelfer", () => {
  it("parst Objekt und moves-Array", () => {
    expect(parseMapping({ "a/b": "c/d" })).toEqual([{ from: "a/b", to: "c/d" }]);
    expect(parseMapping({ moves: [{ from: "x", to: "y" }] })).toEqual([{ from: "x", to: "y" }]);
  });

  it("toImportSpecifier und joinRel", () => {
    expect(toImportSpecifier("apps/hub/src/features/vault", "apps/hub/src/features/vault/domain/x.ts")).toBe(
      "./domain/x.ts",
    );
    expect(toImportSpecifier("apps/hub/src/features/vault", "packages/contracts/src/a.ts")).toBe(
      "../../../../../packages/contracts/src/a.ts",
    );
    expect(joinRel("a/b", "../c/d.ts")).toBe("a/c/d.ts");
  });

  it("isRewriteScope deckt src/test/scripts/e2e ab", () => {
    expect(isRewriteScope("packages/core/src/modules/x.ts")).toBe(true);
    expect(isRewriteScope("packages/core/test/x.test.ts")).toBe(true);
    expect(isRewriteScope("scripts/loadtest.mjs")).toBe(true);
    expect(isRewriteScope("e2e/specs/session.spec.ts")).toBe(true);
    expect(isRewriteScope("docs/readme.md")).toBe(false);
  });
});

describe("collectRelativeImportLiterals (TS-API)", () => {
  it("nimmt import, export und dynamic import type mit", () => {
    const src = `
      import type { A } from "./a.ts";
      import { b } from '../other/b.ts';
      export { C } from "./c.ts";
      const x = await import("./d.ts");
      import { leave } from "@ancientvoid/contracts";
    `;
    const lits = collectRelativeImportLiterals(src, "file.ts");
    expect(lits.map((l) => l.spec)).toEqual(["./a.ts", "../other/b.ts", "./c.ts", "./d.ts"]);
  });
});

describe("rewriteSourceImports", () => {
  it("passt relative Importe an, wenn die Datei verschoben wird", () => {
    const source = `import { x } from "../../shared/util.ts";\nimport type { Y } from "./y.ts";\n`;
    const remap = new Map([
      ["packages/core/src/modules/vault/index.ts", "apps/hub/src/features/vault/index.ts"],
      ["packages/core/src/modules/vault/y.ts", "apps/hub/src/features/vault/y.ts"],
    ]);
    const { source: next, changes } = rewriteSourceImports({
      source,
      filePath: "index.ts",
      oldRel: "packages/core/src/modules/vault/index.ts",
      newRel: "apps/hub/src/features/vault/index.ts",
      remap,
    });
    expect(changes.some((c) => c.oldSpec === "../../shared/util.ts")).toBe(true);
    expect(next).toContain('from "../../../../../packages/core/src/shared/util.ts"');
    expect(next).toContain('from "./y.ts"'); // Mitbewohner mitverschoben
  });

  it("idempotent: schon korrekte Specs bleiben", () => {
    const source = `import { x } from "../../../../../packages/core/src/shared/util.ts";\n`;
    const remap = new Map([
      ["packages/core/src/modules/vault/index.ts", "apps/hub/src/features/vault/index.ts"],
    ]);
    const { source: next, changes } = rewriteSourceImports({
      source,
      filePath: "index.ts",
      oldRel: "packages/core/src/modules/vault/index.ts",
      newRel: "apps/hub/src/features/vault/index.ts",
      remap,
    });
    expect(changes).toEqual([]);
    expect(next).toBe(source);
  });

  it("externe Datei, die auf Verschobenes zeigt, wird umgeschrieben", () => {
    const source = `import { v } from "../modules/vault/index.ts";\n`;
    const remap = new Map([
      ["packages/core/src/modules/vault/index.ts", "apps/hub/src/features/vault/index.ts"],
    ]);
    const { source: next, changes } = rewriteSourceImports({
      source,
      filePath: "x.ts",
      oldRel: "packages/core/src/other/x.ts",
      newRel: "packages/core/src/other/x.ts",
      remap,
    });
    expect(changes).toHaveLength(1);
    expect(next).toContain("apps/hub/src/features/vault/index.ts");
  });
});

describe("mapTarget / expandFileMoves", () => {
  it("mapTarget trifft exakte und Präfix-Treffer", () => {
    const remap = new Map([["a/b", "c/d"]]);
    expect(mapTarget("a/b", remap)).toBe("c/d");
    expect(mapTarget("a/b/x.ts", remap)).toBe("c/d/x.ts");
    expect(mapTarget("z.ts", remap)).toBe("z.ts");
  });

  it("expandFileMoves: Ordner, Skip wenn schon am Ziel", () => {
    const root = tempRoot();
    write(root, "packages/core/src/modules/vault/a.ts", "export const a = 1;\n");
    write(root, "packages/core/src/modules/vault/b.ts", "export const b = 2;\n");
    const { moves, errors } = expandFileMoves(root, [
      { from: "packages/core/src/modules/vault", to: "apps/hub/src/features/vault" },
    ]);
    expect(errors).toEqual([]);
    expect(moves.map((m) => m.oldRel).sort()).toEqual([
      "packages/core/src/modules/vault/a.ts",
      "packages/core/src/modules/vault/b.ts",
    ]);

    // Simuliere schon verschoben
    write(root, "apps/hub/src/features/vault/a.ts", "export const a = 1;\n");
    write(root, "apps/hub/src/features/vault/b.ts", "export const b = 2;\n");
    rmSync(join(root, "packages/core/src/modules/vault"), { recursive: true, force: true });
    const second = expandFileMoves(root, [
      { from: "packages/core/src/modules/vault", to: "apps/hub/src/features/vault" },
    ]);
    expect(second.errors).toEqual([]);
    expect(second.moves).toEqual([]);
    expect(second.skipped.length).toBe(2);
  });
});

describe("runMoveFeature Integration", () => {
  it("dry-run ändert nichts am Dateisystem", () => {
    const root = tempRoot();
    write(
      root,
      "packages/core/src/modules/vault/index.ts",
      `import { helper } from "../../shared/helper.ts";\nexport const v = helper;\n`,
    );
    write(root, "packages/core/src/shared/helper.ts", `export const helper = 1;\n`);
    const lines = [];
    const r = runMoveFeature({
      root,
      pairs: [{ from: "packages/core/src/modules/vault", to: "apps/hub/src/features/vault" }],
      dryRun: true,
      useGit: false,
      log: (l) => lines.push(l),
    });
    expect(r.ok).toBe(true);
    expect(r.moved).toBeGreaterThan(0);
    expect(existsSync(join(root, "packages/core/src/modules/vault/index.ts"))).toBe(true);
    expect(existsSync(join(root, "apps/hub/src/features/vault/index.ts"))).toBe(false);
    expect(lines.some((l) => l.startsWith("dry-run"))).toBe(true);
  });

  it("verschiebt Ordner, schreibt Importe um, zweiter Lauf ist No-op", () => {
    const root = tempRoot();
    write(
      root,
      "packages/core/src/modules/vault/index.ts",
      `import { helper } from "../../shared/helper.ts";\nimport { local } from "./local.ts";\nexport const v = helper + local;\n`,
    );
    write(root, "packages/core/src/modules/vault/local.ts", `export const local = 2;\n`);
    write(root, "packages/core/src/shared/helper.ts", `export const helper = 1;\n`);
    write(
      root,
      "packages/core/test/vault.test.ts",
      `import { v } from "../src/modules/vault/index.ts";\nexport const t = v;\n`,
    );
    write(
      root,
      "scripts/touch-vault.mjs",
      `import { v } from "../packages/core/src/modules/vault/index.ts";\nconsole.log(v);\n`,
    );
    initGit(root);

    const logs = [];
    const r1 = runMoveFeature({
      root,
      pairs: [{ from: "packages/core/src/modules/vault", to: "apps/hub/src/features/vault" }],
      dryRun: false,
      useGit: true,
      log: (l) => logs.push(l),
    });
    expect(r1.ok).toBe(true);
    expect(existsSync(join(root, "packages/core/src/modules/vault/index.ts"))).toBe(false);
    expect(existsSync(join(root, "apps/hub/src/features/vault/index.ts"))).toBe(true);
    expect(existsSync(join(root, "apps/hub/src/features/vault/local.ts"))).toBe(true);

    const movedIndex = readFileSync(join(root, "apps/hub/src/features/vault/index.ts"), "utf8");
    expect(movedIndex).toContain('from "../../../../../packages/core/src/shared/helper.ts"');
    expect(movedIndex).toContain('from "./local.ts"');

    const testFile = readFileSync(join(root, "packages/core/test/vault.test.ts"), "utf8");
    expect(testFile).toContain("apps/hub/src/features/vault/index.ts");

    const script = readFileSync(join(root, "scripts/touch-vault.mjs"), "utf8");
    expect(script).toContain("apps/hub/src/features/vault/index.ts");

    const logs2 = [];
    const r2 = runMoveFeature({
      root,
      pairs: [{ from: "packages/core/src/modules/vault", to: "apps/hub/src/features/vault" }],
      dryRun: false,
      useGit: true,
      log: (l) => logs2.push(l),
    });
    expect(r2.ok).toBe(true);
    expect(r2.moved).toBe(0);
    expect(r2.rewritten).toBe(0);
    expect(readFileSync(join(root, "apps/hub/src/features/vault/index.ts"), "utf8")).toBe(movedIndex);
  });

  it("BUG-0355: Move in tieferen Ordner bleibt über drei Läufe stabil", () => {
    const root = tempRoot();
    write(root, "apps/demo/src/a/x.ts", `import { z } from "../c/z.ts";\nexport const x = z;\n`);
    write(root, "apps/demo/src/c/z.ts", `export const z = 1;\n`);
    const pairs = [{ from: "apps/demo/src/a/x.ts", to: "apps/demo/src/b/deep/x.ts" }];
    for (let i = 0; i < 3; i++) {
      const r = runMoveFeature({ root, pairs, dryRun: false, useGit: false, log: () => {} });
      expect(r.ok).toBe(true);
      expect(readFileSync(join(root, "apps/demo/src/b/deep/x.ts"), "utf8")).toContain(
        'from "../../c/z.ts"',
      );
    }
  });

  it("buildRemap verknüpft old↔new", () => {
    const { remap, reverse } = buildRemap([{ oldRel: "a/x.ts", newRel: "b/x.ts" }]);
    expect(remap.get("a/x.ts")).toBe("b/x.ts");
    expect(reverse.get("b/x.ts")).toBe("a/x.ts");
  });
});
