import { z } from "zod";
import { AttachmentId } from "./attachment.ts";
import { ViewerFamily } from "../code/explorer.ts";

/**
 * EPIC-P92 (ADR-0130): Dateien, die ein Zug im Arbeitsordner der Session
 * erzeugt hat — als Verweis im Event (K5), nie als Bytes. Der Hub erkennt sie
 * am Zugende; die Bytes liefert `/api/code/raw` bzw. der Anhang-Speicher.
 */
export const ARTIFACTS_MAX = 12;
/** Ab dieser Größe wird kein Hash mehr gebildet (Dedup gegen frühere Ergebnisse entfällt). */
export const ARTIFACT_HASH_MAX_BYTES = 64 * 1024 * 1024;
export const ARTIFACT_PATH_MAX = 4096;

export const ArtifactOrigin = z.enum(["written", "found", "named"]);
export type ArtifactOrigin = z.infer<typeof ArtifactOrigin>;

const SHA256 = z.string().regex(/^[a-f0-9]{64}$/);

/** Relativ zum Arbeitsordner, `/`-getrennt — nie absolut, nie ein Sprung nach oben. */
export const ArtifactPath = z
  .string()
  .min(1)
  .max(ARTIFACT_PATH_MAX)
  .refine((p) => !p.startsWith("/") && !p.includes("\\") && !p.includes("\0") && !p.split("/").includes(".."), "kein relativer Pfad innerhalb des Arbeitsordners");

export const ArtifactRef = z.object({
  name: z.string().min(1).max(255),
  path: ArtifactPath,
  mimeType: z.string().max(255),
  bytes: z.number().int().nonnegative(),
  /** Familie des Betrachters (wie `FileMeta.family`); `null` = nur Hex/Download. */
  family: ViewerFamily.nullable(),
  origin: ArtifactOrigin,
  /** sha256 der Bytes bei der Erkennung — Identität für „schon gezeigt" und „Sichern"; null ohne Hash. */
  hash: SHA256.nullable(),
  /** Gesetzt, sobald ein Snapshot im Anhang-Speicher liegt. */
  attachmentId: AttachmentId.optional(),
});
export type ArtifactRef = z.infer<typeof ArtifactRef>;

/** Der Hub hat nach `session.turn_end` im Arbeitsordner gesucht. Leer wird nicht journalisiert. */
export const SessionArtifactsPayload = z.object({
  kind: z.literal("session.artifacts"),
  artifacts: z.array(ArtifactRef).max(ARTIFACTS_MAX),
  /** Wie viele Ergebnisse über `ARTIFACTS_MAX` hinaus es gab — nie still gekürzt. */
  omitted: z.number().int().nonnegative(),
  /** Warum die Suche vorzeitig endete („Zeitbudget überschritten"); null = vollständig. */
  reason: z.string().max(200).nullable(),
});
export type SessionArtifactsPayload = z.infer<typeof SessionArtifactsPayload>;

/** Ein Ergebnis liegt jetzt dauerhaft im Anhang-Speicher. */
export const SessionArtifactSavedPayload = z.object({
  kind: z.literal("session.artifact_saved"),
  path: ArtifactPath,
  attachmentId: AttachmentId,
});
export type SessionArtifactSavedPayload = z.infer<typeof SessionArtifactSavedPayload>;

const CODE_EXTENSIONS: ReadonlySet<string> = new Set([
  // Web
  "js", "mjs", "cjs", "jsx", "ts", "tsx", "mts", "cts", "vue", "svelte", "astro", "css", "scss", "sass", "less", "styl",
  // Skript- und Anwendungssprachen
  "py", "pyi", "rb", "go", "rs", "java", "kt", "kts", "groovy", "c", "h", "cc", "cpp", "cxx", "hpp", "hh", "cs", "fs", "fsx", "php", "swift", "m", "mm", "scala", "clj", "cljs", "ex", "exs", "erl", "hrl", "hs", "lua", "pl", "pm", "r", "jl", "dart", "nim", "zig", "v",
  // Abfragen, Shell, Bau
  "sql", "sh", "bash", "zsh", "fish", "ps1", "psm1", "bat", "cmd", "cmake", "gradle", "sbt", "mk", "nix", "hcl", "tf", "tfvars", "proto", "thrift",
]);
const CODE_BASENAMES: ReadonlySet<string> = new Set(["Dockerfile", "Makefile", "CMakeLists.txt", "Rakefile", "Gemfile", "BUILD", "WORKSPACE", "Justfile"]);

/**
 * Programmtext im weiteren Sinn — ein `write` darauf ist ein Schritt der
 * Arbeit, kein Ergebnis. Bewusst **ohne** `json`/`yaml`/`md`: die sind data
 * wie Config, und ein neues `export.json` darf Ergebnis sein.
 */
export function isCodePath(path: string): boolean {
  const base = path.split("/").pop() ?? path;
  if (CODE_BASENAMES.has(base)) return true;
  const dot = base.lastIndexOf(".");
  return dot > 0 && CODE_EXTENSIONS.has(base.slice(dot + 1).toLowerCase());
}
