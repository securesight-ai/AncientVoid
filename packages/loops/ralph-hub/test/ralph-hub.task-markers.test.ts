import { describe, expect, it } from "vitest";
import { taskMarkers } from "../src/gates.ts";

/** Eine Aufgabenzeile, wie sie in einem Epic steht. */
const task = (id: string, rest: string) => `- [ ] **${id}** ${rest}`;
const core = (mode: string, modul: string) => ["npm", "run", "check:core-migration", "--", mode, modul];

describe("Umzug= und Kanten= auf Aufgabenzeilen (EPIC-P106 T106.3, Riegel 4)", () => {
  it("liefert je Kennung den Gate-Befehl: --moved für Umzug=, --edges für Kanten=", () => {
    const epic = [
      task("T106.5", "Umzug `git-graph` nach `features/git-graph`. · Umzug=git-graph → AC-P106-5/6/7/8"),
      task("T106.4", "`sessions` importiert kein anderes core-Modul mehr · Kanten=sessions · Deps=Mensch:M2 → AC-P106-6/7/8/9"),
    ].join("\n");
    expect(taskMarkers(epic)).toEqual([
      { task: "T106.5", argv: [core("--moved", "git-graph")] },
      { task: "T106.4", argv: [core("--edges", "sessions")] },
    ]);
  });

  it("Zeilen ohne Kennung und Text außerhalb von Aufgabenzeilen liefern nichts", () => {
    const epic = [task("T106.8", "How-to aus den drei Piloten → AC-P106-12"), "", "Siehe Umzug=git-graph im Abschnitt 3.4."].join("\n");
    expect(taskMarkers(epic)).toEqual([]);
  });

  it("stehen mehrere Kennungen an einer Aufgabe, fährt sie alle", () => {
    expect(taskMarkers(task("T106.4", "… · Umzug=sessions · Kanten=sessions"))).toEqual([
      { task: "T106.4", argv: [core("--moved", "sessions"), core("--edges", "sessions")] },
    ]);
  });

  it("eine Kennung, die kein Modulname ist, wird gemeldet und nicht still übersprungen", () => {
    const epic = [task("T106.5", "… · Umzug="), task("T106.6", "… · Kanten=--final"), task("T106.7", "… · Umzug=VCS")].join("\n");
    expect(taskMarkers(epic)).toEqual([
      { task: "T106.5", argv: [], invalid: "Umzug=" },
      { task: "T106.6", argv: [], invalid: "Kanten=--final" },
      { task: "T106.7", argv: [], invalid: "Umzug=VCS" },
    ]);
  });
});
