import { errorText } from "../i18n/index.ts";
import { announceDataFreshness } from "./freshness.ts";
import { fetchHeld } from "./secret-hold.ts";
import { getToken } from "./token.ts";

/** Authorization-Header für Roh-fetch-Aufrufe (Token nie in die URL). */
function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return { authorization: `Bearer ${getToken()}`, ...(extra ?? {}) };
}

export async function apiResponse(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetchHeld(path, {
    ...init,
    headers: {
      // Fastify weist JSON-Content-Type mit leerem Body ab (400) — ein DELETE ohne Body darf ihn nicht tragen.
      ...(init?.body !== undefined && init.body !== null ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${getToken()}`,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  announceDataFreshness(res);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      detail?: string;
      /** EPIC-P117: Satz des Hubs für die Oberfläche (etwa der Grund einer veralteten Freigabe). */
      message?: string;
      code?: string;
    };
    // EPIC-P61 / ADR-0101: strukturierter code -> Katalogschlüssel error.<code>;
    // unbekannter Code zeigt den Hub-Text unverändert.
    throw Object.assign(
      new Error(errorText(body.code, body.error ?? body.detail ?? `${res.status} ${res.statusText}`)),
      { status: res.status, code: body.code, error: body.error, detail: body.message ?? body.detail },
    );
  }
  return res;
}

/** K10: the answer and, when the service worker replayed a saved one, from when. */
export async function stamped<T>(path: string): Promise<{ data: T; cachedAt: string | null }> {
  const res = await apiResponse(path);
  return { data: (await res.json()) as T, cachedAt: res.headers.get("X-AncientVoid-Cached-At") };
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiResponse(path, init);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** T8.2: only a real 401/403 says the token is wrong — offline is not. */
export function isAuthError(err: unknown): boolean {
  const status = (err as { status?: unknown })?.status;
  return status === 401 || status === 403;
}
