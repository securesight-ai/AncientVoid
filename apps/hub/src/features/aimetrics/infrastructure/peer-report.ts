import type { AiMetricsReport } from "@ancientvoid/contracts";
import { AiMetricsReport as AiMetricsReportSchema } from "@ancientvoid/contracts";

const PEER_TIMEOUT_MS = 2_500;

/** GET /api/aimetrics eines Peers mit Zeitlimit; Fehler kommen als `{ error }` zurück. */
export async function fetchPeerReport(url: string, token: string): Promise<AiMetricsReport | { error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PEER_TIMEOUT_MS);
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/api/aimetrics`, {
      headers: { authorization: `Bearer ${token}` },
      signal: ctrl.signal,
    });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    return AiMetricsReportSchema.parse(await res.json());
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}
