import { describe, expect, it } from "vitest";
import { leavesEmptyArchive } from "../../../src/features/overview/domain/archive-view.ts";

describe("leavesEmptyArchive (Nutzerentscheid 21.12.2026)", () => {
  it("letztes Archiv-Stück gelöscht oder zurückgeholt: zurück zu den aktiven Sessions", () => {
    expect(leavesEmptyArchive(true, 1, 0)).toBe(true);
    expect(leavesEmptyArchive(true, 3, 0)).toBe(true);
  });

  it("noch etwas im Archiv: die Ansicht bleibt dort", () => {
    expect(leavesEmptyArchive(true, 3, 2)).toBe(false);
    expect(leavesEmptyArchive(true, 1, 1)).toBe(false);
  });

  it("ein Archiv, das schon leer geöffnet wird, bleibt der Leerzustand („nichts archiviert“)", () => {
    expect(leavesEmptyArchive(true, 0, 0)).toBe(false);
  });

  it("in der aktiven Ansicht wird nichts umgeschaltet", () => {
    expect(leavesEmptyArchive(false, 3, 0)).toBe(false);
    expect(leavesEmptyArchive(false, 0, 0)).toBe(false);
  });
});
