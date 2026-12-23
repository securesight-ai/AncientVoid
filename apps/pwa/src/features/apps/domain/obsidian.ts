import { hasControlChars } from "./target.ts";

/** EPIC-P115 Regel 5: das Ziel der Obsidian-App — `obsidian://open?vault=<Name>[&file=<Pfad>]`. */
type ObsidianUriProblem = "vault" | "path";
export type ObsidianUri = { ok: true; uri: string } | { ok: false; reason: ObsidianUriProblem };

/** Ein relativer Dateipfad: keine Backslashes, keine leeren und keine Punkt-Segmente. */
function isNotePath(path: string): boolean {
  return path.length >= 1 && path.length <= 512 && !hasControlChars(path) && !path.includes("\\")
    && path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** Kodiert die Rohwerte genau einmal — `/` im Dateipfad wird zu `%2F`. Ohne Datei öffnet das Ziel nur den Vault. */
export function obsidianUri(target: { vault: string; file?: string }): ObsidianUri {
  const vault = target.vault.trim();
  if (vault.length < 1 || vault.length > 256 || hasControlChars(vault)) return { ok: false, reason: "vault" };
  const file = target.file;
  if (file !== undefined && !isNotePath(file)) return { ok: false, reason: "path" };
  const vaultOnly = `obsidian://open?vault=${encodeURIComponent(vault)}`;
  return file === undefined ? { ok: true, uri: vaultOnly } : { ok: true, uri: `${vaultOnly}&file=${encodeURIComponent(file)}` };
}
