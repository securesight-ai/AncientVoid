import type { AppEntry } from "./types.ts";

/** EPIC-P115 Regel 3: Zielprüfung als reine Funktion, vor Speichern, Vorschau und Öffnen dieselbe. */

type UrlProblem = "scheme" | "userinfo" | "control" | "host";
export type EmbedProblem = UrlProblem | "query" | "fragment" | "path" | "not-allowed" | "hub";
export type AppUrl = { ok: true; url: URL } | { ok: false; reason: UrlProblem };
export type EmbedUrl = { ok: true; url: URL } | { ok: false; reason: EmbedProblem };

const CONTROL = /[\u0000-\u001f\u007f]/;
/** T115.7: Klartext nur zu diesem Rechner — dieselben Namen wie `isSafeOrigin` im Hub. Im Netz bleibt HTTPS Pflicht. */
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

/** Steuerzeichen machen ein Ziel unbrauchbar — die eine Regel für Adressen, Vault-Namen und Pfade. */
export function hasControlChars(value: string): boolean {
  return CONTROL.test(value);
}

/** HTTPS überall, HTTP nur zu diesem Rechner; ohne Zugangsdaten. Steuerzeichen fallen vorher auf, weil der URL-Parser sie still entfernt. */
export function checkAppUrl(input: unknown): AppUrl {
  if (typeof input !== "string") return { ok: false, reason: "host" };
  if (hasControlChars(input)) return { ok: false, reason: "control" };
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, reason: "host" };
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOOPBACK_HOSTS.includes(url.hostname))) return { ok: false, reason: "scheme" };
  if (url.username !== "" || url.password !== "") return { ok: false, reason: "userinfo" };
  if (url.hostname === "") return { ok: false, reason: "host" };
  return { ok: true, url };
}

/** Einbetten nur in eine freigegebene Ursprung, mit Startpfad `/`, ohne Query und Anker; die Hub-Ursprung nie. */
export function checkEmbedUrl(input: unknown, origins: readonly string[], hubOrigin: string): EmbedUrl {
  const parsed = checkAppUrl(input);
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
    const parsed = checkAppUrl(candidate);
    if (parsed.ok && parsed.url.origin === candidate) {
      if (!origins.includes(candidate)) origins.push(candidate);
    } else {
      problems.push(candidate);
    }
  }
  return { origins, problems };
}

/** T115.7: gleiche Site wie der Hub (Schema und Rechner, der Port zählt nicht). Dann teilen ein eigener Tab der App und der Rahmen den Browserspeicher. */
export function sharesSiteWithHub(url: URL, hubOrigin: string): boolean {
  const hub = new URL(hubOrigin);
  return url.protocol === hub.protocol && url.hostname === hub.hostname;
}

export type EntryVerdict = { kind: "embed" | "external" | "device" | "desktop"; problem?: EmbedProblem };

/** Öffnungsart eines Eintrags mit seinem Problem, wenn das Ziel nicht darf. Obsidian und der Starter haben hier kein Ziel. */
export function judgeEntry(entry: AppEntry, opts: { embedOrigins: readonly string[]; hubOrigin: string }): EntryVerdict {
  if (entry.kind === "obsidian") return { kind: "device" };
  // EPIC-P125: Die PWA lädt kein Ziel, sie nennt nur die Kennung — die Zielprüfung der Regel 3 greift nicht.
  if (entry.kind === "desktop") return { kind: "desktop" };
  if (entry.kind === "external") {
    const external = checkAppUrl(entry.url);
    return external.ok ? { kind: "external" } : { kind: "external", problem: external.reason };
  }
  const embed = checkEmbedUrl(entry.url, opts.embedOrigins, opts.hubOrigin);
  return embed.ok ? { kind: "embed" } : { kind: "embed", problem: embed.reason };
}
