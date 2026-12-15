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

describe("Metrik= und Messung= auf Aufgabenzeilen (EPIC-P112 T112.8)", () => {
  const arch = (...args: string[]) => ["npm", "run", "check:architektur", "--", ...args];
  const mess = (keys: string) => ["node", "scripts/check-messlauf-tag.mjs", "--keys", keys];

  it("Metrik=Nk und Metrik=Nk:scope werden zu check:architektur --metric", () => {
    const epic = [
      task("T112.13", "factory Tür · Metrik=N9:hub/factory · Metrik=N15:hub/factory → AC-P112-4"),
      task("T112.11", "session-diff · Metrik=N8 · Metrik=N11 → AC-P112-4"),
    ].join("\n");
    expect(taskMarkers(epic)).toEqual([
      {
        task: "T112.13",
        argv: [arch("--metric", "N9", "--scope", "hub/factory"), arch("--metric", "N15", "--scope", "hub/factory")],
      },
      { task: "T112.11", argv: [arch("--metric", "N8"), arch("--metric", "N11")] },
    ]);
  });

  it("Metrik=N19 (T112.118) ist eine gültige Kennung, N20 nicht", () => {
    expect(taskMarkers(task("T112.119", "N19-Treffer nach infrastructure · Metrik=N19 → AC-P112-9"))).toEqual([
      { task: "T112.119", argv: [arch("--metric", "N19")] },
    ]);
    expect(taskMarkers(task("T112.a", "… · Metrik=N19:hub/fleet"))).toEqual([
      { task: "T112.a", argv: [arch("--metric", "N19", "--scope", "hub/fleet")] },
    ]);
    expect(taskMarkers(task("T112.b", "… · Metrik=N20"))).toEqual([{ task: "T112.b", argv: [], invalid: "Metrik=N20" }]);
  });

  it("Messung=K… verlangt check-messlauf-tag", () => {
    expect(taskMarkers(task("T112.46", "sessions E · Messung=K7,K8 → AC-P112-5"))).toEqual([
      { task: "T112.46", argv: [mess("K7,K8")] },
    ]);
  });

  it("ungültige Metrik=/Messung= werden gemeldet", () => {
    const epic = [
      task("T112.a", "… · Metrik="),
      task("T112.b", "… · Metrik=N99"),
      task("T112.c", "… · Messung=K0"),
      task("T112.d", "… · Messung="),
    ].join("\n");
    expect(taskMarkers(epic)).toEqual([
      { task: "T112.a", argv: [], invalid: "Metrik=" },
      { task: "T112.b", argv: [], invalid: "Metrik=N99" },
      { task: "T112.c", argv: [], invalid: "Messung=K0" },
      { task: "T112.d", argv: [], invalid: "Messung=" },
    ]);
  });
});
