import { strFromU8, unzipSync } from "fflate";

// EPIC-P106 T106.57 (Regel 7): Strukturkopie des Office-Lesers aus
// packages/core/src/platform/extract.ts. Die Plattform bleibt im Kern (sie dient auch
// der Attachments-Ablage), die Code-Flaeche darf dort aber nicht importieren — bis zur
// Plattform-Trennung in M4 gilt dieser Doppelpfad. ACHTUNG: beide Fassungen tragen die
// Grenze aus BUG-0109 (nur gelesene Parts entpacken, 128 MB pro Part); wer die eine
// aendert, muss die andere nachziehen.
function xmlText(xml: string, paragraph: RegExp): string {
  return xml
    .replace(paragraph, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** DOCX/XLSX/PPTX are zipped XML — read the text parts directly. */
// BUG-0109: the input cap covers the compressed file only — inflate just the
// parts this function reads, and cap those, or one small file decompresses
// gigabytes (measured: 4.9 MB in, ~4.9 GB RSS out).
const OFFICE_PART = /^(word\/document\.xml|content\.xml|xl\/workbook\.xml|xl\/sharedStrings\.xml|ppt\/slides\/slide\d+\.xml|xl\/worksheets\/sheet\d+\.xml)$/;
const MAX_EXTRACTED_BYTES = 128 * 1024 * 1024;

export function officeText(bytes: Uint8Array, name: string): string {
  const files = unzipSync(bytes, { filter: (f) => OFFICE_PART.test(f.name) });
  for (const [path, data] of Object.entries(files)) if (data.length > MAX_EXTRACTED_BYTES) throw new Error(`extracted entry over size limit: ${path}`);
  const text = (path: string) => (files[path] ? strFromU8(files[path]) : "");
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "docx" || files["word/document.xml"]) return xmlText(text("word/document.xml"), /<\/w:p>|<w:br\/>|<w:tab\/>/g);
  if (ext === "pptx" || Object.keys(files).some((f) => f.startsWith("ppt/slides/"))) {
    return Object.keys(files)
      .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
      .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
      .map((f, i) => `--- Folie ${i + 1} ---\n${xmlText(text(f), /<\/a:p>/g)}`)
      .join("\n\n");
  }
  if (ext === "xlsx" || files["xl/workbook.xml"]) {
    const shared = [...text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText(m[1]!, /<\/t>/g).replace(/\n/g, " "));
    return Object.keys(files)
      .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
      .sort()
      .map((f, i) => {
        const rows = [...text(f).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((row) =>
          [...row[1]!.matchAll(/<c([^>]*)>(?:[\s\S]*?<v>([\s\S]*?)<\/v>)?(?:[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>)?[\s\S]*?<\/c>/g)]
            .map((c) => (/t="s"/.test(c[1]!) ? (shared[Number(c[2])] ?? "") : (c[3] ?? c[2] ?? "")))
            .join(";"),
        );
        return `--- Tabelle ${i + 1} ---\n${rows.join("\n")}`;
      })
      .join("\n\n");
  }
  // ODF (odt/ods/odp): content.xml
  return xmlText(text("content.xml"), /<\/text:p>|<\/text:h>/g);
}
