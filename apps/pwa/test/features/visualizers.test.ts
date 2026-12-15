// EPIC-P85 T85.5 (AC-P85-4): Die Visualizer-Registry ist Daten, kein Code.
// Ein neues Familieneintrag ist Datensatzpflege — dieser Test beweist die
// Daten-getriebene Mechanik: Zuordnung über Einträge, Abschaltbarkeit pro
// Eintrag, geteilter Resolver aus turns.ts.
import { describe, it, expect } from "vitest";
import { VISUALIZER_ENTRIES, visualizerFuer, type VisualizerEntry } from "../../src/features/session/domain/visualizers/visualizers.ts";
import type { NormalizedEvent } from "../../src/shared/session/ws.ts";

function use(payload: Record<string, unknown>): NormalizedEvent {
  return { type: "tool_use", payload } as NormalizedEvent;
}

describe("EPIC-P85 T85.5: die Registry ist Daten", () => {
  it("read-Familie: Namensliste = die Read-Zeile der gemeinsamen KIND_RULES, mit Eingabe-Schlüsseln", () => {
    const read = VISUALIZER_ENTRIES.find((e) => e.id === "read-family");
    expect(read).toBeDefined();
    expect(read!.inputPathKeys).toContain("path");
    for (const name of ["read", "view", "cat", "open", "read_file", "readfile", "notebookread", "view_image"]) {
      expect(visualizerFuer(use({ id: "c", name }), [read!])).toBe(read);
    }
    expect(visualizerFuer(use({ id: "c", name: "Datei öffnen", kind: "read" }), [read!])).toBe(read);
  });

  it("shell-Familie: die bekannte Namensliste, Auflösung über Ausgabe nicht Eingabe", () => {
    const shell = VISUALIZER_ENTRIES.find((e) => e.id === "shell-family");
    expect(shell).toBeDefined();
    expect(shell!.scanOutput).toBe(true);
    expect(shell!.inputPathKeys).toEqual([]);
    for (const name of ["bash", "shell", "exec", "exec_command", "local_shell_call", "container.exec"]) {
      expect(visualizerFuer(use({ id: "c", name }), [shell!])).toBe(shell);
    }
  });

  it("ein Eintrag ist abschaltbar, ohne Code zu ändern", () => {
    const read = VISUALIZER_ENTRIES.find((e) => e.id === "read-family")!;
    const aus: VisualizerEntry[] = [{ ...read, enabled: false }];
    expect(visualizerFuer(use({ id: "c", name: "read", input: { path: "a.png" } }), aus)).toBeUndefined();
  });

  it("unbekanntes Werkzeug bleibt ohne Eintrag — pi-Umbau darf nichts Verschlucktes erben", () => {
    expect(visualizerFuer(use({ id: "c", name: "grep", input: {} }))).toBeUndefined();
  });

  it("der geteilte Resolver erkennt Namensvarianten für beide Familien", () => {
    const read = VISUALIZER_ENTRIES.find((e) => e.id === "read-family")!;
    const shell = VISUALIZER_ENTRIES.find((e) => e.id === "shell-family")!;
    expect(visualizerFuer(use({ id: "c", name: "namespace.read" }), [read, shell])).toBe(read);
    expect(visualizerFuer(use({ id: "c", tool: "exec_command" }), [read, shell])).toBe(shell);
  });
});
