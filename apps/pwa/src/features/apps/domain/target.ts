import type { AppEntry } from "./types.ts";

/** EPIC-P115 Regel 3: Zielprüfung als reine Funktion, vor Speichern, Vorschau und Öffnen dieselbe. */

type UrlProblem = "scheme" | "userinfo" | "control" | "host";
export type EmbedProblem = UrlProblem | "query" | "fragment" | "path" | "not-allowed" | "hub";
export type HttpsUrl = { ok: true; url: URL } | { ok: false; reason: UrlProblem };
export type EmbedUrl = { ok: true; url: URL } | { ok: false; reason: EmbedProblem };

const CONTROL = /[\u0000-\u001f\u007f]/;

/** Steuerzeichen machen ein Ziel unbrauchbar — die eine Regel für Adressen, Vault-Namen und Pfade. */
export function hasControlChars(value: string): boolean {
  return CONTROL.test(value);
}

/** HTTPS ohne Zugangsdaten; Steuerzeichen fallen vorher auf, weil der URL-Parser sie still entfernt. */
export function checkHttpsUrl(input: unknown): HttpsUrl {
  if (typeof input !== "string") return { ok: false, reason: "host" };
  if (hasControlChars(input)) return { ok: false, reason: "control" };
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, reason: "host" };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "scheme" };
  if (url.username !== "" || url.password !== "") return { ok: false, reason: "userinfo" };
  if (url.hostname === "") return { ok: false, reason: "host" };
  return { ok: true, url };
}

/** Einbetten nur in eine freigegebene Ursprung, mit Startpfad `/`, ohne Query und Anker; die Hub-Ursprung nie. */
export function checkEmbedUrl(input: unknown, origins: readonly string[], hubOrigin: string): EmbedUrl {
  const parsed = checkHttpsUrl(input);
  if (!parsed.ok) return parsed;
  const { url } = parsed;
  if (url.origin === hubOrigin) return { ok: false, reason: "hub" };
  if (!origins.includes(url.origin)) return { ok: false, reason: "not-allowed" };
  if (url.search !== "") return { ok: false, reason: "query" };
  if (url.hash !== "") return { ok: false, reason: "fragment" };
  if (url.pathname !== "/") return { ok: false, reason: "path" };
  return { ok: true, url };
}

/** Bauzeit-Variable `VITE_AV_EMBED_ORIGINS`: Ursprünge mit Komma getrennt. Ungültige überspringen und melden. */
export function parseEmbedOrigins(raw: string | undefined): { origins: string[]; problems: string[] } {
  const origins: string[] = [];
  const problems: string[] = [];
  for (const part of (raw ?? "").split(",")) {
    const candidate = part.trim();
    if (candidate === "") continue;
    const parsed = checkHttpsUrl(candidate);
    if (parsed.ok && parsed.url.origin === candidate) {
      if (!origins.includes(candidate)) origins.push(candidate);
    } else {
      problems.push(candidate);
    }
  }
  return { origins, problems };
}

export type EntryVerdict = { kind: "embed" | "external" | "device"; problem?: EmbedProblem };

/** Öffnungsart eines Eintrags mit seinem Problem, wenn das Ziel nicht darf. Obsidian hat kein Ziel. */
export function judgeEntry(entry: AppEntry, opts: { embedOrigins: readonly string[]; hubOrigin: string }): EntryVerdict {
  if (entry.kind === "obsidian") return { kind: "device" };
  if (entry.kind === "external") {
    const external = checkHttpsUrl(entry.url);
    return external.ok ? { kind: "external" } : { kind: "external", problem: external.reason };
  }
  const embed = checkEmbedUrl(entry.url, opts.embedOrigins, opts.hubOrigin);
  return embed.ok ? { kind: "embed" } : { kind: "embed", problem: embed.reason };
}
