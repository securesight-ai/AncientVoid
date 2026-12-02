/** Netz-Schutz für Registry-Abrufe (ADR-0145 Nr. 6). Nur https, keine lokalen/privaten Literale, Zeit und Größe begrenzt. */

const REGISTRY_TIMEOUT_MS = 5000;
const REGISTRY_MAX_BYTES = 1024 * 1024;

export class RegistryUrlError extends Error {}

function privateV4(h: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

export function assertRegistryUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new RegistryUrlError("ungültige Adresse");
  }
  if (u.protocol !== "https:") throw new RegistryUrlError("nur https erlaubt");
  if (u.username || u.password) throw new RegistryUrlError("Zugangsdaten in der Adresse sind nicht erlaubt");
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) throw new RegistryUrlError("lokale Adresse nicht erlaubt");
  if (privateV4(h) || h === "::1" || h === "::" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)) throw new RegistryUrlError("private Adresse nicht erlaubt");
  return u;
}

export type FetchLike = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/** Holt JSON mit Zeit- und Größenlimit; wirft sprechende Fehler (kein stilles Leer). */
export async function fetchJson(fetchImpl: FetchLike, rawUrl: string): Promise<unknown> {
  const url = assertRegistryUrl(rawUrl);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), REGISTRY_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url.toString(), { signal: ctl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (text.length > REGISTRY_MAX_BYTES) throw new Error("Antwort zu groß");
    return JSON.parse(text);
  } catch (e) {
    if (ctl.signal.aborted) throw new Error(`Zeitlimit ${REGISTRY_TIMEOUT_MS} ms`, { cause: e });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
