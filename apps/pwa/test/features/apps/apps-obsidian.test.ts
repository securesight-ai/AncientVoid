import { describe, expect, it } from "vitest";
import { obsidianUri } from "../../../src/features/apps/domain/obsidian.ts";

/** EPIC-P115 Regel 5 / AC-P115-7: `obsidian://open?vault=<Name>[&file=<Pfad>]`, Rohwerte genau einmal kodiert. */
describe("Ziel für Obsidian", () => {
  it("das Beispiel des Epics: Vault „Mein Team“, Datei „Plan/A & B.md“", () => {
    expect(obsidianUri({ vault: "Mein Team", file: "Plan/A & B.md" })).toEqual({
      ok: true,
      uri: "obsidian://open?vault=Mein%20Team&file=Plan%2FA%20%26%20B.md",
    });
  });

  it("ohne Datei öffnet das Ziel nur den Vault; Leerzeichen, Umlaute, Sonderzeichen und Prozent je einmal kodiert", () => {
    expect(obsidianUri({ vault: "Mein Team" })).toEqual({ ok: true, uri: "obsidian://open?vault=Mein%20Team" });
    expect(obsidianUri({ vault: "A&B 100%", file: "Plan/Überblick Ä.md" })).toEqual({
      ok: true,
      uri: "obsidian://open?vault=A%26B%20100%25&file=Plan%2F%C3%9Cberblick%20%C3%84.md",
    });
    // Einmal dekodiert stehen die Rohwerte wieder da — kein doppelt kodiertes `%25`, kein offenes `&`.
    const params = new URL("obsidian://open?vault=A%26B%20100%25&file=Plan%2F%C3%9Cberblick%20%C3%84.md").searchParams;
    expect(params.get("vault")).toBe("A&B 100%");
    expect(params.get("file")).toBe("Plan/Überblick Ä.md");
  });

  it("Pfade: absolute Pfade, Backslashes, leere und Punkt-Segmente sind kein Ziel", () => {
    for (const file of ["/Plan/A.md", "Plan\\A.md", "Plan//A.md", "Plan/", "./Plan/A.md", "Plan/../A.md", "Plan/./A.md", ".", "..", "", "Plan/\u0000A.md"]) {
      expect(obsidianUri({ vault: "Mein Team", file }), JSON.stringify(file)).toEqual({ ok: false, reason: "path" });
    }
    expect(obsidianUri({ vault: "Mein Team", file: "Plan/A.md" }).ok).toBe(true);
  });

  it("Vault: leer, nur Leerzeichen, Steuerzeichen oder länger als 256 Zeichen sind kein Ziel", () => {
    for (const vault of ["", "   ", "Mein\nTeam", "x".repeat(257)]) {
      expect(obsidianUri({ vault }), JSON.stringify(vault)).toEqual({ ok: false, reason: "vault" });
    }
    expect(obsidianUri({ vault: "", file: "Plan/A.md" })).toEqual({ ok: false, reason: "vault" });
    expect(obsidianUri({ vault: "x".repeat(256) }).ok).toBe(true);
    expect(obsidianUri({ vault: "  Mein Team  " })).toEqual({ ok: true, uri: "obsidian://open?vault=Mein%20Team" });
  });
});
