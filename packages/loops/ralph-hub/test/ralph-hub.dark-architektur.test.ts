import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DarkWorld } from "./support/dark-world.ts";

type Run = Awaited<ReturnType<DarkWorld["start"]>>;

/**
 * EPIC-P112 T112.8 — Fake-Agent-Test: `Metrik=` auf der Aufgabenzeile lässt das Gate
 * `check:architektur -- --metric` fahren; ohne Beleg wird die Aufgabe nicht erledigt.
 */
const EPIC =
  "# EPIC-X\n\n**Status:** freigegeben\n\n## Aufgaben\n\n- [ ] **T1.1** Feature · Metrik=N8 → AC-X\n\n## Akzeptanzkriterien\n\n- Erste tut etwas.\n";
const CHECKER = [
  "const args = process.argv.slice(2);",
  'if (args[0] !== "--metric" || !args[1]) { console.error("Aufruf: --metric Nk"); process.exit(2); }',
  'console.error("check:architektur: " + args[1] + " ROT (Attrappe — Ist ≠ Ziel)");',
  "process.exit(1);",
].join("\n");
const PACKAGE = `${JSON.stringify(
  {
    name: "p",
    scripts: {
      test: "vitest run",
      "check:knip": "knip",
      "check:architektur": "node check-architektur.mjs",
      build: "tsc",
    },
  },
  null,
  2,
)}\n`;

function worldWithMetrik(): DarkWorld {
  const world = new DarkWorld();
  writeFileSync(join(world.dir, "epics/EPIC-X-beispiel.md"), EPIC);
  writeFileSync(join(world.dir, "check-architektur.mjs"), CHECKER);
  writeFileSync(join(world.dir, "package.json"), PACKAGE);
  world.git(world.dir, "add", "-A");
  world.git(world.dir, "commit", "-q", "-m", "aufgabe");
  world.git(world.dir, "push", "-q", "origin", "main");
  return world;
}

const gateNotes = (run: Run, word: "rot" | "grün") =>
  run.ctx.events.filter(
    (e) => (e.payload as { kind?: string }).kind === "loop.info" && String(e.summary).includes(`Gate je Aufgabe ${word} (T1.1)`),
  );

describe("Metrik= im Dark-Lauf (EPIC-P112 T112.8)", () => {
  it("Fake-Agent ohne Metrik-Beleg: Aufgabe wird nicht erledigt, Lauf blockiert", async () => {
    const world = worldWithMetrik();
    const run = await world.start();
    const end = await run.end();
    expect(end).toMatchObject({ status: "blocked", gate: "verify" });
    expect(String(end.reason)).toContain("Gate je Aufgabe T1.1 nach 3 Versuchen rot");
    expect(String(end.reason)).toContain("npm run check:architektur -- --metric N8 rot");
    expect(gateNotes(run, "grün")).toHaveLength(0);
    expect(world.gh().prs).toHaveLength(0);
  });
});
