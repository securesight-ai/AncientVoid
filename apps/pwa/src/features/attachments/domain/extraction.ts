type Extraction = {
  status: "pending" | "done" | "failed" | "none";
  method: string | null;
  chars: number;
  error: string | null;
};

const METHOD: Record<string, string> = {
  text: "Text",
  pdftotext: "PDF-Text",
  tesseract: "OCR",
  office: "Office",
  gemini: "Gemini",
};

/**
 * Kurzform fuer die Eingabezeile: der Hub-Grund kann ein ganzer Satz sein und
 * presst die Zeile. Der volle Grund bleibt als title/aria erhalten.
 */
export function extractionKurz(a: { extraction: Extraction }): string {
  const e = a.extraction;
  if (e.status === "pending") return "wird gelesen…";
  if (e.status === "done") return `${e.chars.toLocaleString("de-DE")} Zeichen · ${METHOD[e.method ?? ""] ?? e.method}`;
  return "kein Text gelesen";
}

export function extractionGrund(a: { extraction: Extraction }): string {
  const e = a.extraction;
  if (e.status === "failed") return e.error ?? "Kein Text gelesen.";
  return extractionKurz(a);
}
