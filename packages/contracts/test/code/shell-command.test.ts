import { describe, expect, it } from "vitest";
import { shellCommandOf } from "../../src/code/code.ts";

describe("shellCommandOf (ADR-0168)", () => {
  it("„!“ mit Leerzeichen erklärt den Rest zum Befehl — mehrzeilig, mit allem, was folgt", () => {
    expect(shellCommandOf("! npm test")).toBe("npm test");
    expect(shellCommandOf("! echo a && echo b")).toBe("echo a && echo b");
    expect(shellCommandOf("! cat <<EOF\nzeile\nEOF")).toBe("cat <<EOF\nzeile\nEOF");
    // Zeilenumbruch direkt hinter dem „!“ gilt wie ein Leerzeichen.
    expect(shellCommandOf("!\nnpm test")).toBe("npm test");
  });

  it("ein „!“ allein ist ein leerer Befehl — die Fläche sagt, dass einer fehlt", () => {
    expect(shellCommandOf("!")).toBe("");
    expect(shellCommandOf("! ")).toBe("");
  });

  it("alles andere ist ein Prompt — auch „!wichtig“ oder ein „!“ mitten im Text", () => {
    for (const prompt of ["!wichtig bitte antworten", "Hallo ! npm test", " ! npm test", "Sag ! npm test", "!!", ""]) {
      expect(shellCommandOf(prompt), prompt).toBeNull();
    }
  });
});
