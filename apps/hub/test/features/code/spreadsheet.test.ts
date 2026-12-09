import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { columnIndex, spreadsheetSheets } from "../../../src/features/code/index.ts";

/** EPIC-P92 T92.9: Tabellenblätter als Raster — XLSX und ODS, mit Spalte und Begrenzung. */
const zip = (dateien: Record<string, string>): Uint8Array => zipSync(Object.fromEntries(Object.entries(dateien).map(([n, inhalt]) => [n, strToU8(inhalt)])));

describe("spreadsheetSheets (EPIC-P92 T92.9)", () => {
  it("Spaltenbuchstaben → Index", () => {
    expect(columnIndex("A")).toBe(0);
    expect(columnIndex("Z")).toBe(25);
    expect(columnIndex("AA")).toBe(26);
    expect(columnIndex("AB")).toBe(27);
  });

  it("XLSX: geteilte Zeichenketten, Inline-Text, Zahlen, Boolesches — leere Zellen halten die Spalte", () => {
    const xlsx = zip({
      "xl/workbook.xml": '<workbook><sheets><sheet name="Umsatz" sheetId="1" r:id="rId1"/><sheet name="Zweites" sheetId="2" r:id="rId2"/></sheets></workbook>',
      "xl/sharedStrings.xml": "<sst><si><t>Banane &amp; Apfel</t></si><si><t>Zeile</t></si></sst>",
      "xl/worksheets/sheet1.xml":
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>inline</t></is></c></row><row r="3"><c r="B3"><v>12.5</v></c><c r="C3" t="s"><v>0</v></c><c r="D3" t="b"><v>1</v></c></row><row r="4"><c r="A4"><v>3</v></c><c r="B4"><v>4</v></c></row></sheetData></worksheet>',
      "xl/worksheets/sheet2.xml": "<worksheet><sheetData/></worksheet>",
    });
    const sheets = spreadsheetSheets(xlsx, "auswertung.XLSX");
    expect(sheets.map((s) => s.name)).toEqual(["Umsatz", "Zweites"]);
    expect(sheets[0]!.rows).toEqual([
      ["Zeile", "", "inline"],
      [],
      ["", "12.5", "Banane & Apfel", "TRUE"],
      ["3", "4"],
    ]);
    expect(sheets[0]!.truncated).toBe(false);
    expect(sheets[1]!.rows).toEqual([]);
  });

  it("ODS: Zeichenketten und Zahlen, wiederholte Spalten und Zeilen, gedeckte Zellen", () => {
    const ods = zip({
      "content.xml":
        '<office:document-content><office:body><office:spreadsheet><table:table table:name="Daten"><table:table-row><table:table-cell office:value-type="string"><text:p>A</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"/><table:table-cell office:value-type="float" office:value="7"><text:p>7</text:p></table:table-cell></table:table-row><table:table-row table:number-rows-repeated="3"><table:table-cell office:value-type="string"><text:p>x</text:p></table:table-cell></table:table-row><table:table-row><table:covered-table-cell/><table:table-cell office:value-type="percentage" office:value="0.5"><text:p>50%</text:p></table:table-cell></table:table-row></table:table></office:spreadsheet></office:body></office:document-content>',
    });
    const sheets = spreadsheetSheets(ods, "daten.ods");
    expect(sheets).toHaveLength(1);
    expect(sheets[0]!.name).toBe("Daten");
    expect(sheets[0]!.rows).toEqual([
      ["A", "", "", "7"],
      ["x"],
      ["x"],
      ["x"],
      ["", "0.5"],
    ]);
  });

  it("kein XLSX/ODS, kaputtes Zip: leer, kein Fehler", () => {
    expect(spreadsheetSheets(zip({ "x.txt": "x" }), "notizen.txt")).toEqual([]);
    expect(spreadsheetSheets(new Uint8Array([1, 2, 3]), "tabelle.xlsx")).toEqual([]);
  });
});
