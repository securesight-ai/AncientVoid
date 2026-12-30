/** Öffentliche Dienste verlangen einen erkennbaren Absender; mehr als die Art des Programms steht nicht darin. */
const USER_AGENT = "hub-nearby/1.0";

export type Fetch = typeof fetch;

export async function getJson<T>(doFetch: Fetch, url: string, signal: AbortSignal, init: RequestInit = {}): Promise<T> {
  const res = await doFetch(url, { ...init, signal, redirect: "error", headers: { "user-agent": USER_AGENT, "accept-language": "de,en;q=0.5", accept: "application/json", ...(init.headers as Record<string, string> | undefined) } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Texte aus den Kartendaten kommen von Fremden: eine Zeile, begrenzte Länge, keine Zeichen, die Markdown oder Verweise öffnen. */
export function plainText(value: unknown, max = 80): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\p{Cc}\p{Cf}`<>[\]|*_#\\]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();
  return text === "" ? null : text;
}

export function webAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.split(";")[0]!.trim());
    return (url.protocol === "https:" || url.protocol === "http:") && url.href.length <= 200 ? url.href : null;
  } catch {
    return null;
  }
}
