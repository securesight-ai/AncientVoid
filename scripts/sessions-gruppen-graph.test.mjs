/**
 * EPIC-P112 T112.44 — Fixture-Test für sessions-gruppen-graph.
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  METHOD_TO_GROUP,
  analyzeSessionsGruppen,
  classifyCycle,
  cycleEdgeSolution,
  elementaryCycles,
  extractMethodBodies,
  formatMermaid,
  methodNameFromLine,
  parseArgs,
  thisCallsInBody,
} from "./sessions-gruppen-graph.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempDir() {
  const d = mkdtempSync(join(tmpdir(), "sessions-gruppen-"));
  dirs.push(d);
  return d;
}

describe("methodNameFromLine / extractMethodBodies", () => {
  it("erkennt protected/async und überspringt if/for", () => {
    expect(methodNameFromLine("  protected async steerNow(id: string): Promise<Ack> {")).toBe(
      "steerNow",
    );
    expect(methodNameFromLine("  if (x) {")).toBe(null);
    expect(methodNameFromLine("  for (const s of xs) {")).toBe(null);
  });

  it("schneidet Rümpfe und findet this-Aufrufe", () => {
    const src = `
export class Demo {
  protected a(): void {
    this.b();
    this.c();
  }
  protected b(): void {
    this.c();
  }
  protected c(): void {}
}
`;
    const bodies = extractMethodBodies(src);
    expect(bodies.map((m) => m.name)).toEqual(["a", "b", "c"]);
    expect(thisCallsInBody(bodies[0].body)).toEqual(["b", "c"]);
  });
});

describe("elementaryCycles / classifyCycle", () => {
  it("findet 2-Zyklus: L→E Bauordnung, E→L Signale", () => {
    const adj = new Map([
      ["E", new Set(["L"])],
      ["L", new Set(["E"])],
    ]);
    const cycles = elementaryCycles(adj, 4);
    expect(cycles).toEqual([["E", "L"]]);
    expect(cycleEdgeSolution("L", "E")).toBe("bauordnung");
    expect(cycleEdgeSolution("E", "L")).toBe("signale");
    const c = classifyCycle(["E", "L"]);
    expect(c.solution).toBe("Bauordnung (Vorwärts) + SessionSignale (Rückweg)");
  });

  it("Q→E ist Bauordnung (injiziert), E→Q ist Signale", () => {
    expect(cycleEdgeSolution("Q", "E")).toBe("bauordnung");
    expect(cycleEdgeSolution("E", "Q")).toBe("signale");
    expect(classifyCycle(["E", "Q"]).solution).toBe(
      "Bauordnung (Vorwärts) + SessionSignale (Rückweg)",
    );
  });
});

describe("analyzeSessionsGruppen", () => {
  it("aggregiert Gruppen-Kanten aus Fixture-Kette", () => {
    const root = tempDir();
    const app = join(root, "apps/hub/src/features/sessions/application");
    mkdirSync(app, { recursive: true });
    writeFileSync(
      join(app, "fixture-chain.ts"),
      `export class SessionRuntime {
  emitSystem(): void {}
  list(): void { this.emitSystem(); }
  ensureWorkdir(): void { this.emitSystem(); }
  createImpl(): void { this.list(); this.ensureWorkdir(); }
}
`,
    );
    const result = analyzeSessionsGruppen({
      repo: root,
      files: ["fixture-chain.ts"],
    });
    expect(result.missingFiles).toEqual([]);
    expect(result.edges).toEqual(
      expect.arrayContaining([
        { from: "Q", to: "E", count: 1 },
        { from: "W", to: "E", count: 1 },
        { from: "L", to: "Q", count: 1 },
        { from: "L", to: "W", count: 1 },
      ]),
    );
    expect(formatMermaid(result)).toContain("flowchart LR");
    expect(formatMermaid(result)).toContain("Q -->|1| E");
  });

  it("meldet fehlende Ketten-Dateien wenn files gesetzt", () => {
    const root = tempDir();
    mkdirSync(join(root, "apps/hub/src/features/sessions/application"), { recursive: true });
    const result = analyzeSessionsGruppen({
      repo: root,
      files: ["missing-chain.ts"],
    });
    expect(result.missingFiles.length).toBe(1);
  });

  it("leere CHAIN_FILES: keine fehlenden Dateien", () => {
    const result = analyzeSessionsGruppen({ repo: tempDir(), files: [] });
    expect(result.missingFiles).toEqual([]);
    expect(result.methodCount).toBe(0);
    expect(result.edges).toEqual([]);
  });
});

describe("parseArgs / METHOD_TO_GROUP", () => {
  it("parst --json und --repo", () => {
    expect(parseArgs(["--json", "--repo", "/tmp/x"])).toMatchObject({
      json: true,
      repo: "/tmp/x",
    });
  });

  it("deckt §3.6-Kernmethoden ab", () => {
    expect(METHOD_TO_GROUP.subscribe).toBe("E");
    expect(METHOD_TO_GROUP.steerImpl).toBe("S");
    expect(METHOD_TO_GROUP.makeContext).toBe("infrastructure");
    expect(METHOD_TO_GROUP.createImpl).toBe("L");
  });
});

describe("Repo-Lauf", () => {
  it("T112.52: CHAIN_FILES leer — keine Ketten-Analyse mehr nötig", () => {
    const result = analyzeSessionsGruppen();
    expect(result.files).toEqual([]);
    expect(result.missingFiles).toEqual([]);
    expect(result.methodCount).toBe(0);
    expect(result.edges).toEqual([]);
    expect(result.unmapped).toEqual([]);
  });
});
