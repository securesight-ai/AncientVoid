/** Ein Dokument der Übersicht — Pfad, erste Überschrift, Größe. */
export interface ProjectDoc {
  path: string;
  title: string | null;
  bytes: number;
}

/** Verzeichnis-Gruppe der Dokumentübersicht; „." ist das Projekt-Stammverzeichnis. */
export interface DocGroup {
  dir: string;
  items: ProjectDoc[];
}

export function groupDocs(docs: readonly ProjectDoc[]): DocGroup[] {
  const groups = new Map<string, ProjectDoc[]>();
  for (const doc of docs) {
    const dir = doc.path.includes("/") ? doc.path.slice(0, doc.path.lastIndexOf("/")) : ".";
    (groups.get(dir) ?? groups.set(dir, []).get(dir)!).push(doc);
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] === "." ? -1 : b[0] === "." ? 1 : a[0].localeCompare(b[0])))
    .map(([dir, items]) => ({ dir, items }));
}

export function dirLabel(dir: string): string {
  return dir === "." ? "Stammverzeichnis" : dir;
}

/** Der stabilste gemeinsame Kern eines Snippets: führender Titel/Whitespace
 * * ist weg, gekürzt — genug, um den Abschnitt im gerenderten Dokument
 * wiederzufinden, ohne von Markdown-Formatierung abzuhängen. */
export function snippetAnchor(snippet: string): string {
  // \u0002/\u0003 sind Markierungszeichen des Hubs, kein Text — sie dürfen den
  // Anker nicht verschieben, sonst findet die Dokuansicht ihren eigenen Treffer
  // nicht wieder.
  return snippet.replace(/[\u0002\u0003]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
}

export function docName(doc: ProjectDoc): string {
  return doc.path.slice(doc.path.lastIndexOf("/") + 1);
}
