import { describe, expect, it } from "vitest";
import { endsWithQuestion, foldedPreview } from "../../../src/features/session/domain/message-fold.ts";

const long = Array.from({ length: 12 }, (_, i) => `Zeile ${i + 1} mit etwas Inhalt, damit sie zählt.`).join("\n");

describe("foldedPreview", () => {
  it("kurze Nachrichten werden nie gefaltet — kein Knopf ohne Verborgenes", () => {
    expect(foldedPreview("Fertig.", "agent", true)).toBeNull();
    expect(foldedPreview("x".repeat(350), "user", false)).toBeNull();
    expect(foldedPreview("a\n\nb\n\nc\n\nd\n\ne", "agent", false)).toBeNull();
  });

  it("lange Nachrichten zeigen die ersten Zeilen und enden mit Auslassung", () => {
    const preview = foldedPreview(long, "agent", true)!;
    expect(preview.split("\n")).toHaveLength(5);
    expect(preview).toMatch(/^Zeile 1 .*…$/s);
    const block = foldedPreview("wort ".repeat(300), "user", false)!;
    expect(block.length).toBeLessThan(300);
    expect(block).toMatch(/wort …$/);
  });

  it("die Vorschau ist lesbarer Text, keine halbe Auszeichnung", () => {
    const preview = foldedPreview(`## Ergebnis\n\n**Fertig** mit [Bericht](out/b.md)\n\`\`\`ts\nconst a = 1;\n\`\`\`\n| A | B |\n| --- | --- |\n${long}`, "agent", true)!;
    expect(preview).toContain("Ergebnis\nFertig mit Bericht\nconst a = 1;\n| A | B |");
  });

  it("eine Frage am Ende ist nie zugeklappt, auch mit Auszeichnung und in älteren Antworten", () => {
    for (const tail of ["Soll ich das so machen?", "**Soll ich das so machen?**", "Passt das? ", "(oder doch rot?)"]) expect(foldedPreview(`${long}\n\n${tail}`, "agent", false)).toBeNull();
  });

  it("in der jüngsten Antwort genügt eine Frage mitten im Text — außer in Code und Adressen", () => {
    expect(foldedPreview(`${long}\n\nRot oder grün? Ich warte.`, "agent", true)).toBeNull();
    expect(foldedPreview(`${long}\n\nRot oder grün? Ich warte.`, "agent", false)).not.toBeNull();
    expect(foldedPreview(`${long}\n\n\`a ? b : c\` und https://x.de/?q=1 sind keine.`, "agent", true)).not.toBeNull();
  });

  it("die eigene Nachricht faltet auch als Frage — sie fragt nicht den Nutzer", () => {
    expect(foldedPreview(`${long}\nGeht das?`, "user", true)).not.toBeNull();
  });
});

describe("endsWithQuestion", () => {
  it("erkennt die Frage hinter Auszeichnung, nicht mitten im Text", () => {
    expect(["Weiter?", "**Weiter?**", "„Weiter?“ "].every(endsWithQuestion)).toBe(true);
    expect(endsWithQuestion("Wie gesagt? Nein.")).toBe(false);
  });
});
