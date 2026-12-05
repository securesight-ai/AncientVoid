/**
 * EPIC-P101 T101.5 — Tarjan-SCC Feature-Zyklen und Sperrklinke.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildFeatureGraph,
  checkFeatureCycles,
  compareFeatureCycles,
  extractImportSpecs,
  largestCycleScc,
  parseBaseline,
  tarjanScc,
} from "./check-feature-cycles.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempRoot() {
  const root = mkdtempSync(join(tmpdir(), "feature-cycles-"));
  dirs.push(root);
  return root;
}

function write(root, rel, body) {
  const path = join(root, rel);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
}

describe("extractImportSpecs", () => {
  it("nimmt Typ-Importe und dynamische Importe mit", () => {
    const specs = extractImportSpecs(`
      import type { A } from "./a.ts";
      import { b } from "../other/b.ts";
      export type { C } from "./c.ts";
      const x = await import("./d.ts");
      // import { fake } from "./nope.ts";
      /* import { fake2 } from "./nope2.ts"; */
    `);
    expect(specs).toEqual(["./a.ts", "../other/b.ts", "./c.ts", "./d.ts"]);
  });
});

describe("tarjanScc / largestCycleScc", () => {
  it("findet einen 3er-Zyklus", () => {
    const graph = new Map([
      ["a", new Set(["b"])],
      ["b", new Set(["c"])],
      ["c", new Set(["a"])],
      ["d", new Set(["a"])],
    ]);
    const sccs = tarjanScc(graph);
    expect(sccs.some((s) => s.length === 3)).toBe(true);
    const { maxScc, cycles } = largestCycleScc(graph);
    expect(maxScc).toBe(3);
    expect(cycles[0].sort()).toEqual(["a", "b", "c"]);
  });

  it("ohne Zyklen ist maxScc 0", () => {
    const graph = new Map([
      ["a", new Set(["b"])],
      ["b", new Set(["c"])],
      ["c", new Set()],
    ]);
    expect(largestCycleScc(graph).maxScc).toBe(0);
  });
});

describe("buildFeatureGraph", () => {
  it("baut Kanten aus relativen Feature-Importen inkl. type", () => {
    const root = tempRoot();
    const features = join(root, "features");
    write(features, "alpha/a.ts", `import type { B } from "../beta/b.ts";\n`);
    write(features, "beta/b.ts", `import { C } from "../gamma/c.ts";\nexport type B = number;\n`);
    write(features, "gamma/c.ts", `export const C = 1;\n`);
    const { graph, nodes } = buildFeatureGraph(features);
    expect(nodes).toEqual(["alpha", "beta", "gamma"]);
    expect([...graph.get("alpha")]).toEqual(["beta"]);
    expect([...graph.get("beta")]).toEqual(["gamma"]);
    expect([...graph.get("gamma")]).toEqual([]);
  });

  it("fehlender Ordner → leerer Graph", () => {
    const { graph, missing } = buildFeatureGraph(join(tempRoot(), "does-not-exist"));
    expect(missing).toBe(true);
    expect(graph.size).toBe(0);
  });
});

describe("parseBaseline / compareFeatureCycles", () => {
  it("parst scopes-Form", () => {
    expect(parseBaseline({ scopes: { pwa: 26, hub: 0 } })).toEqual({ pwa: 26, hub: 0 });
  });

  it("OK bei Erst-Einführung und gemessen ≤ Baseline", () => {
    const r = compareFeatureCycles({
      measured: { pwa: 26, hub: 0, core: 0 },
      baseline: { pwa: 26, hub: 0, core: 0 },
      refBaseline: null,
      ref: "origin/main",
    });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/Erst-Einführung/);
    expect(r.detail).not.toMatch(/^OK/);
  });

  it("ROT wenn größte SCC wächst", () => {
    const r = compareFeatureCycles({
      measured: { pwa: 27, hub: 0, core: 0 },
      baseline: { pwa: 26, hub: 0, core: 0 },
      refBaseline: { pwa: 26, hub: 0, core: 0 },
    });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/wuchs/);
  });

  it("ROT wenn Baseline-Datei gegenüber Ref wächst", () => {
    const r = compareFeatureCycles({
      measured: { pwa: 26, hub: 0, core: 0 },
      baseline: { pwa: 30, hub: 0, core: 0 },
      refBaseline: { pwa: 26, hub: 0, core: 0 },
      ref: "origin/main",
    });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/Baseline für pwa wuchs/);
  });

  it("OK wenn gemessen und Baseline schrumpfen", () => {
    const r = compareFeatureCycles({
      measured: { pwa: 20, hub: 0, core: 0 },
      baseline: { pwa: 20, hub: 0, core: 0 },
      refBaseline: { pwa: 26, hub: 0, core: 0 },
    });
    expect(r.ok).toBe(true);
  });
});

describe("checkFeatureCycles (Fixture-Zyklus)", () => {
  it("erkennt absichtlichen Feature-Zyklus und scheitert gegen Baseline 0", () => {
    const root = tempRoot();
    write(root, "apps/pwa/src/features/one/a.ts", `import { b } from "../two/b.ts";\n`);
    write(root, "apps/pwa/src/features/two/b.ts", `import { a } from "../one/a.ts";\nexport const b = 1;\n`);
    // hub fehlt → 0; core leer ohne Kanten → 0
    mkdirSync(join(root, "packages/core/src/modules"), { recursive: true });
    writeFileSync(
      join(root, ".feature-cycles-baseline.json"),
      JSON.stringify({ scopes: { pwa: 0, hub: 0, core: 0 } }),
    );
    const err = Object.assign(new Error("missing"), {
      status: 128,
      stderr: "fatal: path '.feature-cycles-baseline.json' exists on disk, but not in 'origin/main'",
    });
    const r = checkFeatureCycles({
      root,
      ref: "origin/main",
      execFile: () => {
        throw err;
      },
    });
    expect(r.measured.pwa).toBe(2);
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/pwa/);
  });
});
