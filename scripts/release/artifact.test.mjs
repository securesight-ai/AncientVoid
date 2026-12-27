import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildManifest, contractFacts, diffTrees, hashTree, sha256 } from "./artifact.mjs";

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

describe("contracts-Tarball (EPIC-P116 T116.8)", () => {
  it("trägt die Release-Version, ist gebaut (dist/*.js, keine .ts-Quellen, keine Tests) und byte-gleich bei jedem Bau", { timeout: 60_000 }, async () => {
    const { packContracts } = await import("./artifact.mjs");
    const { execFileSync } = await import("node:child_process");
    const a = packContracts({ version: "9.8.7", out: join(root, "pack-a") });
    const b = packContracts({ version: "9.8.7", out: join(root, "pack-b") });
    expect(a.file).toBe("ancientvoid-contracts-9.8.7.tgz");
    expect(a.sha256).toBe(b.sha256);
    const list = execFileSync("tar", ["-tzf", join(root, "pack-a", a.file)], { encoding: "utf8" }).split("\n").filter(Boolean);
    expect(list).toContain("package/package.json");
    expect(list).toContain("package/dist/index.js");
    expect(list).toContain("package/dist/index.d.ts");
    expect(list.some((f) => f.startsWith("package/src/") || (/\.ts$/.test(f) && !f.endsWith(".d.ts")))).toBe(false);
    expect(list.some((f) => /\.test\./.test(f) || f.includes("/test/"))).toBe(false);
    const pkg = JSON.parse(execFileSync("tar", ["-xzOf", join(root, "pack-a", a.file), "package/package.json"], { encoding: "utf8" }));
    expect(pkg.version).toBe("9.8.7");
    expect(pkg.exports["."]).toEqual({ types: "./dist/index.d.ts", default: "./dist/index.js" });
    expect(pkg.files).toEqual(["dist"]);
    // Der Beweis, der in v1.1.0 fehlte: ein Verbraucher unter node_modules kann das Paket mit Node laden.
    const use = join(root, "use"); mkdirSync(join(use, "node_modules/@ancientvoid"), { recursive: true });
    execFileSync("tar", ["-xzf", join(root, "pack-a", a.file), "-C", use]);
    renameSync(join(use, "package"), join(use, "node_modules/@ancientvoid/contracts"));
    symlinkSync(join(process.cwd(), "node_modules/zod"), join(use, "node_modules/zod"));
    const n = execFileSync("node", ["--input-type=module", "-e", "import('@ancientvoid/contracts').then((m) => console.log(Object.keys(m).length))"], { cwd: use, encoding: "utf8" });
    expect(Number(n)).toBeGreaterThan(100);
  });
  // BUG-0441: wie der Fall darüber baut auch dieser contracts — unter Last brauchte der Bau länger als die 15 s des Satzes.
  it("funktioniert auch mit relativem Zielpfad (so ruft ihn die CI auf)", { timeout: 60_000 }, async () => {
    const { packContracts } = await import("./artifact.mjs");
    const cwd = process.cwd();
    process.chdir(root);
    try { expect(packContracts({ repoRoot: cwd, version: "9.8.7", out: "rel-out" }).file).toBe("ancientvoid-contracts-9.8.7.tgz"); } finally { process.chdir(cwd); }
  });
  it("das Manifest nennt den Tarball nur, wenn es einen gibt", () => {
    const input = { sha: "a".repeat(40), version: "1.0.0", builtAt: "2026-12-22T00:00:00.000Z", pwaFiles: {}, hub: { file: "h", sha256: "x" }, contracts: {} };
    expect(buildManifest(input)).not.toContain("contractsPackage");
    expect(buildManifest({ ...input, contractsPackage: { file: "c.tgz", sha256: "y" } })).toContain('"contractsPackage"');
  });
});

describe("Hub-Paket mit Stand und PWA (EPIC-P116)", () => {
  it("trägt release.json und die PWA und ist byte-gleich bei jedem Bau", { timeout: 60_000 }, async () => {
    const { packHub } = await import("./artifact.mjs");
    const { execFileSync } = await import("node:child_process");
    const repo = join(root, "repo"); mkdirSync(repo, { recursive: true });
    const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8" });
    git("init", "-q"); writeFileSync(join(repo, "package.json"), "{}\n"); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@x.invalid", "commit", "-qm", "x");
    const pwa = tree("pwa-in", { "index.html": "<html>", "assets/a.js": "1" });
    const input = { repoRoot: repo, sha: "d".repeat(40), version: "1.2.3", builtAt: "2026-12-22T00:00:00.000Z", pwaDir: pwa };
    const a = packHub(input);
    const old = process.umask(0o002); // andere Rechtemaske darf nichts ändern
    let b; try { b = packHub(input); } finally { process.umask(old); }
    expect(sha256(a)).toBe(sha256(b));
    writeFileSync(join(root, "p.tgz"), a);
    const list = execFileSync("tar", ["-tzf", join(root, "p.tgz")], { encoding: "utf8" }).split("\n");
    expect(list).toEqual(expect.arrayContaining(["ancientvoid/release.json", "ancientvoid/apps/pwa/dist/index.html", "ancientvoid/package.json"]));
    const rel = JSON.parse(execFileSync("tar", ["-xzOf", join(root, "p.tgz"), "ancientvoid/release.json"], { encoding: "utf8" }));
    expect(rel).toMatchObject({ sha: "d".repeat(40), version: "1.2.3", dirty: false });
  });
});
