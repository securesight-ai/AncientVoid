import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { DarkWorld } from "./support/dark-world.ts";

/**
 * EPIC-P96 T96.14 S5b (ADR-0129 Nachtrag 21.12.2026): ein Dark-Lauf auf einem Fabric-Ziel (`FAB-…`), das nur im Hub existiert.
 * Der Vertrag kommt aus `LoopDarkGate.contract`; ohne ihn (oder mit einer Option statt des Gates) startet nichts.
 */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const TARGET = "FAB-0123456789abcdef0123-t1";
const CONTRACT = `# ${TARGET} — Beispiel

**Status:** freigegeben — Fabric-Projekt project-0123456789abcdef0123, Auftrag per API angelegt.

## Aufgaben

- [ ] **T1.1** Erste

## Akzeptanzkriterien

- **REQ-A-001** — Pflicht
`;

describe("Fabric-Ziel ohne Datei auf main", () => {
  it("startet nicht, wenn der Hub keinen Vertrag liefert", async () => {
    await expect(world.start({ options: { target: TARGET } })).rejects.toThrow(/keine Epic-\/Bug-Datei/);
    expect(world.agentRuns()).toBe("");
  });

  it("ein Vertragstext aus den Start-Optionen wird nie genommen", async () => {
    await expect(world.start({ options: { target: TARGET, contract: CONTRACT } })).rejects.toThrow(/keine Epic-\/Bug-Datei/);
  });

  it("mit Vertrag vom Gate: Lauf geht durch bis zum Merge, nichts vom Vertrag landet im Commit oder PR", async () => {
    const gate = { ...world.gate(), contract: (t: string) => (t === TARGET ? CONTRACT : null) };
    const run = await world.start({ gate, options: { target: TARGET } });
    const end = await run.end(20_000);
    expect(end).toMatchObject({ status: "merged" });
    const branches = world.git(world.origin, "for-each-ref", "--format=%(refname:short)", "refs/heads/ralph/");
    expect(branches).toContain(TARGET);
    const head = world.gh().prs[0]!.headRefOid;
    expect(world.git(world.dir, "ls-tree", "-r", "--name-only", head)).not.toContain(`epics/${TARGET}.md`);
  });
});
