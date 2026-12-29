/**
 * Chat-Fassade — Dateien aus dem Einfügen.
 *
 * Einfügen (Strg+V) ist der schnelle Weg für ein Bild: gemacht, eingefügt, gesendet. Der
 * Text darf dabei nicht angefasst werden — ist die Ablage ohne Datei, passiert hier nichts
 * und das Eingabefeld fügt ein, wie es immer tat.
 */
export function pasteFiles(clipboard: { files?: ArrayLike<File> } | undefined | null): File[] {
  const files = clipboard?.files;
  if (!files || files.length === 0) return [];
  return Array.from(files);
}
