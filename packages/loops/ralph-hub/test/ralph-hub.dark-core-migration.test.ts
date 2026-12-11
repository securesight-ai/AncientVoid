import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DarkWorld } from "./support/dark-world.ts";

type Run = Awaited<ReturnType<DarkWorld["start"]>>;

/**
 * EPIC-P106 T106.3 — Riegel 4 (AC-P106-4): `Umzug=<modul>` und `Kanten=<modul>` auf einer Aufgabenzeile lassen
 * das Gate je Aufgabe `check:core-migration` fahren. Ein unvollständiger Umzug wird nicht erledigt; der Lauf
 * endet blockiert mit der Ausgabe des Checks. Der Checker ist eine Attrappe im Testprojekt: rot, solange der
 * Agent nicht „umgezogen“ hat (`umgezogen/moved-<modul>` für `--moved`, `umgezogen/edges-<modul>` für `--edges`).
 */
const EPIC = "# EPIC-X\n\n**Status:** freigegeben\n\n## Aufgaben\n\n- [ ] **T1.1** `beispiel` aus core nach features/beispiel · Umzug=beispiel\n\n## Akzeptanzkriterien\n\n- Erste tut etwas.\n";
const CHECKER = [
  'import { existsSync } from "node:fs";',
  "const [mode, modul] = process.argv.slice(2);",
  'if ((mode !== "--moved" && mode !== "--edges") || !modul) { console.error("Aufruf: --moved <modul> | --edges <modul>"); process.exit(2); }',
  'if (!existsSync("umgezogen/" + mode.slice(2) + "-" + modul)) {',
  '  console.log(mode.slice(2) + " " + modul + ": Regel 1 verletzt — packages/core/src/modules/" + modul + " existiert noch (Attrappe)");',
  "  process.exit(1);",
  "}",
].join("\n");
const PACKAGE = `${JSON.stringify({ name: "p", scripts: { test: "vitest run", "check:knip": "knip", "check:core-migration": "node check-core-migration.mjs", build: "tsc" } }, null, 2)}\n`;

/** Eine Welt, deren Aufgabe die Kennung trägt und deren Projekt die Checker-Attrappe als npm-Skript führt. */
function worldWithTask(marker: string): DarkWorld {
  const world = new DarkWorld();
  writeFileSync(join(world.dir, "epics/EPIC-X-beispiel.md"), EPIC.replace("Umzug=beispiel", marker));
  writeFileSync(join(world.dir, "check-core-migration.mjs"), CHECKER);
  writeFileSync(join(world.dir, "package.json"), PACKAGE);
  world.git(world.dir, "add", "-A");
  world.git(world.dir, "commit", "-q", "-m", "aufgabe");
  world.git(world.dir, "push", "-q", "origin", "main");
  return world;
}

const gateNotes = (run: Run, word: "rot" | "grün") =>
  run.ctx.events.filter((e) => (e.payload as { kind?: string }).kind === "loop.info" && String(e.summary).includes(`Gate je Aufgabe ${word} (T1.1)`));

/** Die Fehlversuche je Aufgabe, wie der Lauf den Cursor zuletzt gesichert hat. */
const taskFails = (run: Run): unknown => (run.cursors.at(-1)?.dark as { taskFails?: unknown } | undefined)?.taskFails;

describe("Umzug= und Kanten= im Dark-Lauf (EPIC-P106 T106.3, AC-P106-4)", () => {
  it("ein unvollständiger Umzug wird nicht erledigt: Der Lauf endet blockiert mit der Ausgabe des Checks", async () => {
    const world = worldWithTask("Umzug=beispiel");
    const run = await world.start();
    const end = await run.end();
    expect(end).toMatchObject({ status: "blocked", gate: "verify" });
    expect(String(end.reason)).toContain("Gate je Aufgabe T1.1 nach 3 Versuchen rot");
    expect(String(end.reason)).toContain("npm run check:core-migration -- --moved beispiel rot: moved beispiel: Regel 1 verletzt");
    expect(taskFails(run)).toEqual({ "T1.1": 3 });
    expect(gateNotes(run, "rot")).toHaveLength(2);
    expect(gateNotes(run, "grün")).toHaveLength(0);
    expect(world.gh().prs).toHaveLength(0);
    // K5: die Ausgabe des Checks im Grund bleibt kompakt.
    for (const event of run.ctx.events) expect(JSON.stringify(event).length).toBeLessThan(4 * 1024);
  });

  it("Kanten=: dasselbe mit `--edges <modul>`", async () => {
    const world = worldWithTask("Kanten=beispiel");
    const run = await world.start();
    const end = await run.end();
    expect(end).toMatchObject({ status: "blocked", gate: "verify" });
    expect(String(end.reason)).toContain("npm run check:core-migration -- --edges beispiel rot: edges beispiel: Regel 1 verletzt");
    expect(taskFails(run)).toEqual({ "T1.1": 3 });
    expect(world.gh().prs).toHaveLength(0);
  });

  it("ist der Umzug laut Checker vollständig, passiert die Aufgabe das Gate und der Lauf mergt", async () => {
    const world = worldWithTask("Umzug=beispiel");
    world.behave({ work: "umzug" });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(gateNotes(run, "grün")).toHaveLength(1);
    expect(gateNotes(run, "rot")).toHaveLength(0);
  });

  it("eine Kennung ohne Modulname wird im Grund gemeldet, nicht still übersprungen", async () => {
    const world = worldWithTask("Umzug=");
    const run = await world.start();
    const end = await run.end();
    expect(end).toMatchObject({ status: "blocked", gate: "verify" });
    expect(String(end.reason)).toContain("Aufgabenzeile T1.1: Umzug= ist keine gültige Kennung");
    expect(gateNotes(run, "grün")).toHaveLength(0);
  });
});
