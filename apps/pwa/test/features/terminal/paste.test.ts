import { describe, expect, it } from "vitest";
import { cleanPaste, isUnbracketedBlock, lineCount } from "../../../src/features/terminal/domain/paste.ts";
import { bufferText } from "../../../src/features/terminal/domain/buffer-text.ts";
import { cleanPlace, placeFromOsc7 } from "../../../src/features/terminal/domain/place.ts";
import { keyboardOpen } from "../../../src/features/terminal/domain/terminal-viewport.ts";

describe("cleanPaste", () => {
  it("vereinheitlicht Umbrüche und nimmt das Enter am Ende weg", () => {
    expect(cleanPaste("a\r\nb\rc\n\n")).toBe("a\nb\nc");
    expect(cleanPaste("ls\n")).toBe("ls");
    expect(cleanPaste("\r\n")).toBe("");
  });
  it("lässt keine Einfügeklammer und keine Steuerzeichen durch, Tab bleibt", () => {
    expect(cleanPaste("a\u001b[201~\u0003\tb\u009b\u202e")).toBe("a[201~\tb");
  });
  it("zählt Zeilen", () => {
    expect([lineCount(""), lineCount("a"), lineCount("a\nb")]).toEqual([0, 1, 2]);
  });
});

describe("isUnbracketedBlock", () => {
  it("erkennt eingefügte Blöcke, nicht aber Tippen, Enter und Einfügeklammern", () => {
    expect(isUnbracketedBlock("a\rb")).toBe(true);
    for (const data of ["a", "\r", "ls\r", "\u001b[200~a\rb\u001b[201~", "\u001b[A"]) expect(isUnbracketedBlock(data), JSON.stringify(data)).toBe(false);
  });
});

describe("bufferText", () => {
  const buffer = (lines: [string, boolean][]) => ({
    length: lines.length,
    getLine: (y: number) => lines[y] && { isWrapped: lines[y]![1], translateToString: (trim?: boolean) => (trim ? lines[y]![0].trimEnd() : lines[y]![0]) },
  });
  it("verbindet umbrochene Zeilen und behält Leerzeichen am Umbruch", () => {
    expect(bufferText(buffer([["echo ", false], ["eins  ", true], ["", false], ["zwei ", false], ["   ", false]]))).toBe("echo eins\n\nzwei");
  });
  it("leerer Puffer ergibt leeren Text", () => expect(bufferText(buffer([["  ", false]]))).toBe(""));
});

describe("Ort", () => {
  it("liest OSC 7 und weist anderes ab", () => {
    expect(placeFromOsc7("file://box/tmp/a%20b")).toBe("box:/tmp/a b");
    expect(placeFromOsc7("file:///tmp/%zz")).toBe("/tmp/%zz");
    expect(placeFromOsc7("https://x/")).toBeNull();
  });
  it("kürzt am Anfang und entfernt unsichtbare Zeichen", () => {
    expect(cleanPlace("a\u202eb\u0007")).toBe("ab");
    const long = cleanPlace(`${"x".repeat(300)}/ende`);
    expect(long).toHaveLength(120);
    expect(long.endsWith("/ende")).toBe(true);
  });
});

describe("keyboardOpen", () => {
  const base = { focused: true, inset: 0, height: 850, fullHeight: 850 };
  it("nur mit Fokus und deutlich kleinerer Fläche oder verdecktem Streifen", () => {
    expect(keyboardOpen(base)).toBe(false);
    expect(keyboardOpen({ ...base, height: 420 })).toBe(true);
    expect(keyboardOpen({ ...base, height: 790 })).toBe(false);
    expect(keyboardOpen({ ...base, inset: 300 })).toBe(true);
    expect(keyboardOpen({ ...base, height: 420, focused: false })).toBe(false);
  });
});
