import type { FileMeta } from "@ancientvoid/contracts";

export type RenderKind = "markdown" | "mermaid" | "json" | "yaml" | "table" | "notebook" | "svg" | "html" | "archive" | "office";
const OFFICE = new Set(["docx", "xlsx", "pptx", "odt", "ods", "odp"]);
const ARCHIVE = new Set(["zip", "jar", "whl", "apk"]);

export function renderKindOf(meta: FileMeta, name?: string | null): RenderKind | null {
  // EPIC-P92: ein Anhang liegt unter seiner Id — die Endung kommt dann aus seinem Namen.
  const ext = (name ?? meta.path).toLowerCase().split(".").pop() ?? "";
  if (meta.family === "text") {
    if (ext === "md" || ext === "markdown") return "markdown";
    if (ext === "mmd" || ext === "mermaid") return "mermaid";
    if (ext === "json") return "json";
    if (ext === "yaml" || ext === "yml") return "yaml";
    if (ext === "csv" || ext === "tsv") return "table";
    if (ext === "ipynb") return "notebook";
    if (ext === "svg") return "svg";
    if (ext === "html" || ext === "htm") return "html";
    return null;
  }
  if (OFFICE.has(ext)) return "office";
  if (ARCHIVE.has(ext)) return "archive";
  return null;
}
