import { mediaIo } from "./io-defaults.ts";
import type { MediaIo, MediaToolOptions, MediaToolResult } from "./ports.ts";

/**
 * EPIC-P10.5: external programs (yt-dlp, ffmpeg, ffprobe, tesseract) with
 * cancel, timeout and line-wise progress. Nothing goes through a shell.
 * EPIC-P112 T112.25: Spawn hinter MediaIo (infrastructure).
 */
export type ToolRunner = (cmd: string, args: readonly string[], opts?: MediaToolOptions) => Promise<MediaToolResult>;

export const runTool: ToolRunner = (cmd, args, opts = {}) => mediaIo().runTool(cmd, args, opts);

function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/**
 * A link a person may hand to the downloader: http(s), no credentials in
 * the URL, no local or tailnet address (the hub must not become a proxy
 * into the own network). Names resolving to private addresses are not
 * caught here — yt-dlp only speaks to sites it has an extractor for, and
 * the generic one follows only media links.
 */
export function checkMediaUrl(raw: string, io: MediaIo = mediaIo()): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "Kein gültiger Link.";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "Nur http(s)-Links.";
  if (u.username || u.password) return "Links mit Zugangsdaten werden nicht geholt.";
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".ts.net")) return "Lokale Adressen werden nicht geholt.";
  const kind = io.isIP(host);
  if (kind === 4 && privateV4(host)) return "Lokale Adressen werden nicht geholt.";
  if (kind === 6 && (host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80") || host.startsWith("::ffff:"))) return "Lokale Adressen werden nicht geholt.";
  return null;
}
