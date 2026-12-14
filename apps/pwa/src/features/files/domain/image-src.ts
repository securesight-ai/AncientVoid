/** EPIC-P92: Bildpfad relativ zur Markdown-Datei — nur innerhalb des gleichen Zielorts, nie per Schema oder `..` über die Wurzel. */
export function resolveImageSrc(baseDir: string, src: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith("//") || src.includes("\\") || src.includes("\0")) return null;
  const clean = src.split("#")[0]!;
  if (!clean || clean.startsWith("/")) return null;
  const teile = [...(baseDir ? baseDir.split("/") : []), ...clean.split("/")];
  const out: string[] = [];
  for (const teil of teile) {
    if (!teil || teil === ".") continue;
    if (teil === "..") {
      if (out.length === 0) return null;
      out.pop();
      continue;
    }
    out.push(teil);
  }
  return out.join("/");
}
