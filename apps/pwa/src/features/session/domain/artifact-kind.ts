import type { ArtifactRef } from "@ancientvoid/contracts";

const GLYPH: readonly [RegExp, string][] = [
  [/^(zip|jar|whl|apk|tar|gz|tgz|7z)$/, "🗜️"],
  [/^(xlsx|ods|csv|tsv)$/, "📊"],
  [/^(pptx|odp)$/, "📽️"],
  [/^(md|markdown)$/, "📝"],
  [/^(html|htm)$/, "🌐"],
  [/^(json|yaml|yml)$/, "🧾"],
  [/^ipynb$/, "🗒️"],
  [/^(mmd|mermaid)$/, "🔀"],
  [/^(docx|odt|txt|rtf|adoc)$/, "📄"],
];

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function artifactGlyph(ref: ArtifactRef): string {
  const ext = extensionOf(ref.name);
  const hit = GLYPH.find(([re]) => re.test(ext));
  if (hit) return hit[1];
  if (ref.family === "image") return "🖼️";
  if (ref.family === "pdf") return "📕";
  if (ref.family === "audio") return "🎧";
  if (ref.family === "video") return "🎬";
  return "📎";
}

/** Miniatur nur für Passives: Bilder und SVG als <img>. HTML, Mermaid und alles andere öffnet erst der Betrachter. */
export function artifactHasThumb(ref: ArtifactRef): boolean {
  return ref.family === "image" || extensionOf(ref.name) === "svg";
}
