import { describe, expect, it } from "vitest";
import { guessDelimiter, jsonNodes, parseDelimited, parseInline, parseMarkdown, parseNotebook, safeHref, splitHighlighted } from "../../../src/features/files/domain/render-model.ts";

describe("render-model (ADR-0058 §7–§8)", () => {
  it("splitHighlighted schließt/öffnet Spans an Zeilengrenzen", () => {
    expect(splitHighlighted('<span class="c">a\nb</span>\nc')).toEqual(['<span class="c">a</span>', '<span class="c">b</span>', "c"]);
  });

  it("CSV: Anführungszeichen, Komma und Zeilenumbruch im Feld, CRLF", () => {
    expect(parseDelimited('a,"b,1","x\ny"\r\nc,d,e', ",")).toEqual([["a", "b,1", "x\ny"], ["c", "d", "e"]]);
    expect(guessDelimiter("x.csv", "a;b;c\n1;2;3")).toBe(";");
    expect(guessDelimiter("x.tsv", "a,b")).toBe("\t");
  });

  it("Markdown: gefährliche Links werden zu Text, kein HTML entsteht", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
    expect(safeHref("https://a.example")).toBe("https://a.example");
    expect(parseInline("[x](javascript:alert(1))").every((i) => i.t === "text")).toBe(true);
    const blocks = parseMarkdown("# T\n\n<script>alert(1)</script>\n\n```mermaid\ngraph TD\n```\n\n- a\n- b\n\n| h |\n|---|\n| c |");
    expect(blocks.map((b) => b.t)).toEqual(["heading", "para", "code", "list", "table"]);
    expect(blocks[1]).toMatchObject({ inline: [{ t: "text", text: "<script>alert(1)</script>" }] });
  });

  // BUG-0403: der Browser übergeht C0/NUL/C1 vor und Tab/CR/LF im Schema — der Filter darf das nicht als relativen Pfad durchlassen.
  it("Markdown: Steuerzeichen vor oder im Schema machen keinen Anker", () => {
    for (const prefix of ["\u0001", "\u0000", "\u007f", "\u0085", "\u0001\u0002"]) {
      expect(safeHref(`${prefix}javascript:window.__xss=1`)).toBeNull();
      expect(safeHref(`${prefix}javascript:window.__xss=1/x`)).toBeNull();
      expect(safeHref(`${prefix}//evil.example`)).toBeNull();
      expect(safeHref(`${prefix}data:text/html,x`)).toBeNull();
      expect(parseInline(`[x](${prefix}javascript:window.__xss=1)`).every((i) => i.t === "text")).toBe(true);
    }
    expect(safeHref("java\tscript:window.__xss=1")).toBeNull();
    expect(safeHref("jav\x01ascript:window.__xss=1")).toBeNull();
    expect(safeHref("javascript:window.__xss=1\u0001")).toBeNull();
    // Gegenprobe: erlaubte Ziele bleiben Anker.
    expect(safeHref("  https://a.example/p  ")).toBe("https://a.example/p");
    expect(safeHref("mailto:a@b.example")).toBe("mailto:a@b.example");
    expect(safeHref("./ordner/datei.md")).toBe("./ordner/datei.md");
    expect(safeHref("datei.md")).toBe("datei.md");
    expect(safeHref("#abschnitt")).toBe("#abschnitt");
    expect(parseInline("[x](\u0001javascript:window.__xss=1) [y](./a/b.md)").map((i) => i.t)).toEqual(["text", "text", "link"]);
  });

  it("JSON-Baum: begrenzt Breite und liefert Typen", () => {
    const n = jsonNodes({ a: [1, 2], b: "x", c: null }, "$");
    expect(n.children?.map((c) => c.kind)).toEqual(["array", "string", "null"]);
  });

  it("Notebook: Text-/PNG-Ausgaben, HTML-Ausgabe wird nicht gerendert, kaputtes JSON benannt", () => {
    const nb = JSON.stringify({ cells: [
      { cell_type: "code", source: ["print(1)"], outputs: [{ output_type: "stream", text: ["1\n"] }, { output_type: "display_data", data: { "text/html": "<script>x</script>" } }, { output_type: "display_data", data: { "image/png": "iVBORw0KGgo=" } }] },
      { cell_type: "markdown", source: "# Hi" },
    ] });
    const res = parseNotebook(nb);
    expect(res.ok && res.cells[0]!.outputs.map((o) => o.kind)).toEqual(["text", "other", "image"]);
    expect(parseNotebook("{").ok).toBe(false);
  });
});
