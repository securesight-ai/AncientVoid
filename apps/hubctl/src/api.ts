/** Shared hub access for hubctl commands — base URL, token, JSON fetch. */

export const BASE = process.env.ANCIENTVOID_URL ?? "http://127.0.0.1:7373";
// ADR-0164: fehlt das Geräte-Token, meldet hubctl mit dem Zugang, den der Hub der Arbeitsumgebung
// der Session reicht — der passt für genau eine Route (`activity`); jede andere weist ihn ab.
const TOKEN = process.env.ANCIENTVOID_TOKEN || process.env.ANCIENTVOID_ACTIVITY_TOKEN || "";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(`${res.status} ${res.statusText}: ${body.error ?? ""}`, { cause: res.status });
  }
  return (await res.json()) as T;
}
