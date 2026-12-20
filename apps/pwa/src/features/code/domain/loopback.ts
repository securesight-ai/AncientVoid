/**
 * EPIC-P119 T119.6 (ADR-0156): erste Loopback-Adresse mit Port in der Ausgabe eines Befehls.
 * `localhost`, `0.0.0.0` und `[::1]` werden zu `127.0.0.1`, weil der Arbeitsplatz nur diese Origin freigibt (ADR-0059).
 */
const LOOPBACK_URL = /(?<![\w/:.-])https?:\/\/(?:127\.0\.0\.1|0\.0\.0\.0|localhost|\[::1\]):(\d{1,5})(?!\d)(\/[^\s"'<>]*)?/i;

export function loopbackFromOutput(text: string): string | null {
  const match = LOOPBACK_URL.exec(text);
  if (!match) return null;
  const port = Number(match[1]);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) return null;
  const raw = match[2] && match[2] !== "/" ? match[2].replace(/[.,;:]+$/, "") : "/";
  const path = raw.startsWith("/") ? raw : `/${raw}`;
  return `http://127.0.0.1:${port}${path === "/" ? "/" : path}`;
}
