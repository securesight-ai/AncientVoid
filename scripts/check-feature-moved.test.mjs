/**
 * P104 (Dark-Lauf) A9 — Strukturcheck je Umzugsaufgabe: „umgezogen“ heißt Schichten im Feature
 * und ein leeres bzw. gelöschtes core-Modul (Lehre aus T101.20/T101.27).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { featureMovedProblems, listFeatures } from "./check-feature-moved.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const repo = (files) => {
  const root = mkdtempSync(join(tmpdir(), "moved-"));
  dirs.push(root);
  for (const f of files) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), "export {};\n");
  }
  return root;
};
const layers = (f) => ["domain", "application", "infrastructure", "presentation"].map((l) => `apps/hub/src/features/${f}/${l}/x.ts`);

describe("featureMovedProblems", () => {
  it("vollständig geschichtet und core-Modul fehlt → umgezogen", () => {
    expect(featureMovedProblems(repo(layers("vault")), "hub", "vault")).toEqual([]);
  });

  it("nur presentation verschoben, core-Modul steht → nicht umgezogen (access-Fall)", () => {
    const root = repo(["apps/hub/src/features/access/presentation/a.ts", "packages/core/src/modules/access/ledger.ts"]);
    const p = featureMovedProblems(root, "hub", "access").join("|");
    expect(p).toContain("domain");
    expect(p).toContain("application");
    expect(p).toContain("infrastructure");
    expect(p).toContain("packages/core/src/modules/access");
  });

  it("ein leeres core-Modul (nur Verzeichnisse) zählt als geleert; eine Datei darin nicht", () => {
    const root = repo(layers("sessions"));
    mkdirSync(join(root, "packages/core/src/modules/sessions/leer"), { recursive: true });
    expect(featureMovedProblems(root, "hub", "sessions")).toEqual([]);
    writeFileSync(join(root, "packages/core/src/modules/sessions/leer/x.ts"), "export {};\n");
    expect(featureMovedProblems(root, "hub", "sessions").join("|")).toContain("packages/core/src/modules/sessions");
  });

  it("Schichtordner anderswo zählen nicht (nur unter apps/<seite>/src/features/<f>/)", () => {
    const root = repo(["packages/core/src/modules/sessions/domain/a.ts", "packages/core/src/modules/sessions/application/a.ts", "packages/core/src/modules/sessions/infrastructure/a.ts", "packages/core/src/modules/sessions/presentation/a.ts"]);
    expect(featureMovedProblems(root, "hub", "sessions").length).toBeGreaterThan(0);
  });

  it("leere Schichtordner zählen nicht", () => {
    const root = repo(["apps/hub/src/features/x/presentation/a.ts"]);
    for (const l of ["domain", "application", "infrastructure"]) mkdirSync(join(root, `apps/hub/src/features/x/${l}`), { recursive: true });
    expect(featureMovedProblems(root, "hub", "x").join("|")).toContain("domain");
  });

  it("PWA: nur die Schichten, kein core-Modul", () => {
    const root = repo(["apps/pwa/src/features/a/domain/x.ts", "apps/pwa/src/features/a/application/x.ts", "apps/pwa/src/features/a/infrastructure/x.ts", "apps/pwa/src/features/a/presentation/x.ts"]);
    expect(featureMovedProblems(root, "pwa", "a")).toEqual([]);
  });

  it("listFeatures vereinigt Hub-Features und core-Module", () => {
    const root = repo(["apps/hub/src/features/a/presentation/x.ts", "packages/core/src/modules/b/x.ts"]);
    expect(listFeatures(root, "hub")).toEqual(["a", "b"]);
  });
});

describe("heutiger Stand des Repos (Fertig-Kriterium A9)", () => {
  it("die CLI ist rot und nennt access als nicht umgezogen, solange sein core-Modul existiert", () => {
    const r = spawnSync("node", ["scripts/check-feature-moved.mjs", "access"], { cwd: REPO, encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(r.stderr + r.stdout).toContain("access");
  });
});
