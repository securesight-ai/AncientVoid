import { strFromU8, unzipSync } from "fflate";

/**
 * EPIC-P92 T92.9: Tabellenblätter als Raster — XLSX und ODS lesen Zellen mit ihrer Spalte,
 * damit ein Ergebnis wie „Auswertung.xlsx" im Betrachter als Tabelle erscheint statt als
 * Semikolon-Zeile. Rein lesend, streng begrenzt (Zeilen/Spalten), keine Formeln, kein Layout.
 */

export interface SheetGrid {
  name: string;
  rows: string[][];
  truncated: boolean;
}

const MAX_ROWS = 2000;
const MAX_COLS = 200;
const MAX_PART_BYTES = 64 * 1024 * 1024;
const PARTS = /^(xl\/workbook\.xml|xl\/sharedStrings\.xml|xl\/worksheets\/sheet\d+\.xml|content\.xml)$/;

function decodeXml(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, "&");
}

/** Spaltenbuchstaben → Index: A=0, Z=25, AA=26. */
export function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function pushRow(rows: string[][], cells: string[], truncated: { value: boolean }): void {
  if (rows.length >= MAX_ROWS) {
    truncated.value = true;
    return;
  }
  rows.push(cells.slice(0, MAX_COLS));
}

function xlsxSheets(files: Record<string, Uint8Array>): SheetGrid[] {
  const text = (path: string) => (files[path] ? strFromU8(files[path]) : "");
  const shared = [...text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => decodeXml(m[1]!).trim());
  const names = [...text("xl/workbook.xml").matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => decodeXml(m[1]!));
  return Object.keys(files)
    .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
    .map((file, i) => {
      const rows: string[][] = [];
      const truncated = { value: false };
      for (const row of text(file).matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
        const rowIndex = Number(/r="(\d+)"/.exec(row[1]!)?.[1] ?? rows.length + 1);
        while (rows.length < Math.min(rowIndex, MAX_ROWS) - 1) pushRow(rows, [], truncated);
        const cells: string[] = [];
        let col = 0;
        for (const c of row[2]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const attrs = c[1]!;
          const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1];
          if (ref) col = columnIndex(ref);
          const body = c[2] ?? "";
          let value: string;
          if (/t="s"/.test(attrs)) value = shared[Number(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "-1")] ?? "";
          else if (/t="inlineStr"/.test(attrs)) value = decodeXml(/<t[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1] ?? "");
          else if (/t="b"/.test(attrs)) value = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] === "1" ? "TRUE" : "FALSE";
          else value = decodeXml(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "").trim();
          if (col >= MAX_COLS) {
            truncated.value = true;
          } else {
            while (cells.length < col) cells.push("");
            cells.push(value);
          }
          col += 1;
        }
        pushRow(rows, cells, truncated);
      }
      return { name: names[i] ?? `Tabelle ${i + 1}`, rows, truncated: truncated.value };
    });
}

function odsSheets(files: Record<string, Uint8Array>): SheetGrid[] {
  const xml = files["content.xml"] ? strFromU8(files["content.xml"]) : "";
  const sheets: SheetGrid[] = [];
  for (const table of xml.matchAll(/<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g)) {
    const name = decodeXml(/table:name="([^"]*)"/.exec(table[1]!)?.[1] ?? `Tabelle ${sheets.length + 1}`);
    const rows: string[][] = [];
    const truncated = { value: false };
    for (const row of table[2]!.matchAll(/<table:table-row\b([^>]*)>([\s\S]*?)<\/table:table-row>/g)) {
      const cells: string[] = [];
      for (const cell of row[2]!.matchAll(/<table:(covered-table-cell|table-cell)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:\1>)/g)) {
        const attrs = cell[2]!;
        const repeated = Math.min(Number(/table:number-columns-repeated="(\d+)"/.exec(attrs)?.[1] ?? "1"), MAX_COLS);
        if (cell[1] === "covered-table-cell") {
          for (let k = 0; k < repeated && cells.length < MAX_COLS; k++) cells.push("");
          continue;
        }
        const body = cell[3] ?? "";
        const raw = /office:value="([^"]*)"/.exec(attrs)?.[1];
        const value = /office:value-type="float|percentage|currency"/.test(attrs) && raw !== undefined ? raw : [...body.matchAll(/<text:p>([\s\S]*?)<\/text:p>/g)].map((p) => decodeXml(p[1]!)).join("\n");
        for (let k = 0; k < repeated; k++) {
          if (cells.length >= MAX_COLS) {
            truncated.value = true;
            break;
          }
          cells.push(value);
        }
      }
      // Leere Wiederholungszeilen (table:number-rows-repeated am Ende) nicht aufblähen.
      const rowsRepeated = Math.min(Number(/table:number-rows-repeated="(\d+)"/.exec(row[1]!)?.[1] ?? "1"), MAX_ROWS);
      for (let k = 0; k < rowsRepeated && rows.length < MAX_ROWS; k++) pushRow(rows, cells, truncated);
      if (rows.length >= MAX_ROWS) truncated.value = true;
    }
    while (rows.length > 0 && rows.at(-1)!.every((c) => c === "")) rows.pop();
    sheets.push({ name, rows, truncated: truncated.value });
  }
  return sheets;
}

/** Die Blätter einer Tabelle — leer bei allem, was kein XLSX/ODS ist (kein Fehler, kein Raten). */
export function spreadsheetSheets(bytes: Uint8Array, name: string): SheetGrid[] {
  const ext = name.toLowerCase().split(".").pop();
  if (ext !== "xlsx" && ext !== "ods") return [];
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => PARTS.test(f.name) });
  } catch {
    return [];
  }
  for (const [, data] of Object.entries(files)) if (data.length > MAX_PART_BYTES) return [];
  return ext === "xlsx" ? xlsxSheets(files) : odsSheets(files);
}
