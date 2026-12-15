import { describe, expect, it } from "vitest";
import { splitBacklog, tailWellFormed } from "../../../src/features/terminal/presentation/terminal.routes.ts";

describe("splitBacklog", () => {
  it("teilt ohne Surrogatpaare zu zerreissen (4-Byte-Zeichen am Rand)", () => {
    const text = `${"a".repeat(15)}\u{1F600}b`;
    expect(splitBacklog(text, 16)).toEqual([`${"a".repeat(15)}\u{1F600}`, "b"]);
  });

  it("ASCII wird an der vorgegebenen Stelle geteilt", () => {
    expect(splitBacklog("abc", 2)).toEqual(["ab", "c"]);
    expect(splitBacklog("", 16)).toEqual([]);
  });
});

describe("tailWellFormed", () => {
  it("fällt eine abgeschnittene zweite Paarhälfte am Anfang weg", () => {
    // Schnitt mitten im Paar: die zweite Hälfte allein wäre ein � — weg.
    expect(tailWellFormed(`x\u{1F600}yz`, 3)).toBe("yz");
    // Schnitt genau vor dem Paar: es bleibt heil.
    expect(tailWellFormed(`x\u{1F600}yz`, 4)).toBe(`\u{1F600}yz`);
    expect(tailWellFormed("abcdef", 3)).toBe("def");
    expect(tailWellFormed("ab", 5)).toBe("ab");
  });
});
