import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildManifest, contractFacts, diffTrees, hashTree } from "./artifact.mjs";

const root = mkdtempSync(join(tmpdir(), "artifact-test-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const tree = (name, files) => { const dir = join(root, name); for (const [p, text] of Object.entries(files)) { mkdirSync(join(dir, p, ".."), { recursive: true }); writeFileSync(join(dir, p), text); } return dir; };

describe("Build-Artefakt (EPIC-P116 T116.6, AC-P116-4)", () => {
  it("gleiche Dateien → gleicher Hash-Baum, unabhängig von der Anlegereihenfolge", () => {
    const a = hashTree(tree("a", { "x.js": "1", "assets/y.css": "2" }));
    const b = hashTree(tree("b", { "assets/y.css": "2", "x.js": "1" }));
    expect(diffTrees(a, b)).toEqual([]);
    expect(Object.keys(a)).toEqual(["assets/y.css", "x.js"]);
  });
  it("meldet verschiedene, fehlende und zusätzliche Dateien", () => {
    const a = hashTree(tree("c", { "x.js": "1", "only-a.txt": "a" }));
    const b = hashTree(tree("d", { "x.js": "CHANGED", "only-b.txt": "b" }));
    expect(diffTrees(a, b)).toEqual(["only-a.txt: fehlt im zweiten Bau", "only-b.txt: fehlt im ersten Bau", "x.js: Inhalt verschieden"]);
  });
  it("Manifest ist deterministisch und trägt keine Wanduhr", () => {
    const input = { sha: "a".repeat(40), version: "0.1.0", builtAt: "2026-12-16T11:34:56.000Z", pwaFiles: { "x.js": "h" }, hub: { file: "h.tar.gz", sha256: "s" } };
    expect(buildManifest(input)).toBe(buildManifest({ ...input }));
    expect(JSON.parse(buildManifest(input))).toMatchObject({ schemaVersion: 1, version: "0.1.0", pwa: { files: { "x.js": "h" } } });
  });
  it("contractFacts liest Tour-Protokoll und hasht die Wächter-Fixtures", () => {
    const files = { "apps/pwa/vite.config.ts": "const m = { tourProtocol: 3 };", "apps/hub/test/fixtures/db-schema.sql": "a", "apps/hub/test/fixtures/route-inventory.txt": "b" };
    const facts = contractFacts((p) => files[p]);
    expect(facts.tourProtocol).toBe(3);
    expect(facts.dbSchemaSha256).toHaveLength(64);
    expect(facts.dbSchemaSha256).not.toBe(facts.routeInventorySha256);
    expect(() => contractFacts((p) => (p.endsWith("vite.config.ts") ? "nichts" : "x"))).toThrow(/tourProtocol/);
  });
});
