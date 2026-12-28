import { describe, expect, it } from "vitest";
import { VAULT_NAME_PATTERN } from "@ancientvoid/contracts";
import { copyName } from "../../../src/features/vault/domain/copy-name.ts";
import { NO_PREFS, pinnedFirst, rememberFolder, togglePin } from "../../../src/features/vault/domain/prefs.ts";

describe("copyName", () => {
  it("ergibt immer einen Namen, den der Hub annimmt", () => {
    const now = new Date(2026, 11, 28, 14, 5);
    expect(copyName("ordner/Prüfung.md", "Kopie", now)).toBe("Pruefung Kopie 2026-12-28 1405");
    expect(copyName("a.mdx", "Kopie", now, 1)).toBe("a Kopie 2026-12-28 1405-2");
    for (const path of ["日本.md", ".md", `${"x".repeat(300)}.md`, "a?b*.md"]) expect(copyName(path, "Kopie", now), path).toMatch(VAULT_NAME_PATTERN);
  });
});

describe("Vorlieben", () => {
  it("merkt höchstens sechs Ordner, den letzten zuerst und ohne Doppelte", () => {
    let prefs = NO_PREFS;
    for (const f of ["1", "2", "3", "4", "5", "6", "7", "3"]) prefs = rememberFolder(prefs, f);
    expect(prefs.folders).toEqual(["3", "7", "6", "5", "4", "2"]);
  });
  it("heftet je Ordner an und stellt Angeheftete voran, fehlende stören nicht", () => {
    const prefs = togglePin(togglePin(NO_PREFS, "/v", "b"), "/v", "weg");
    const files = [{ path: "a" }, { path: "b" }];
    expect(pinnedFirst(files, prefs.pins["/v"]!).map((f) => f.path)).toEqual(["b", "a"]);
    expect(togglePin(prefs, "/v", "b").pins["/v"]).toEqual(["weg"]);
  });
});
