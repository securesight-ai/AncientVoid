import { describe, expect, it } from "vitest";
import { pasteFiles } from "../../../src/features/chat/domain/paste-files.ts";

const Datei = (name: string, typ: string): File => ({ name, type: typ, size: 12 }) as File;

describe("chat: Dateien aus dem Einfügen (domain)", () => {
  it("nimmt ein eingefügtes Bild an", () => {
    const ablage = { files: [Datei(" screenshot.png", "image/png")] };
    expect(pasteFiles(ablage).map((one) => one.name)).toEqual([" screenshot.png"]);
  });

  it("lässt reines Einfügen von Text dem Eingabefeld", () => {
    expect(pasteFiles({ files: [] })).toEqual([]);
    expect(pasteFiles(undefined)).toEqual([]);
    expect(pasteFiles(null)).toEqual([]);
  });

  it("lässt mehrere Dateien gelten, wie sie sind", () => {
    const ablage = { files: [Datei("a.png", "image/png"), Datei("notiz.txt", "text/plain")] };
    expect(pasteFiles(ablage).map((one) => one.type)).toEqual(["image/png", "text/plain"]);
  });
});
