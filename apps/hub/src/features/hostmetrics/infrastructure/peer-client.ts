import type { ZodType } from "zod";
import type { HostMetricsPeer } from "../application/ports.ts";

const PEER_TIMEOUT_MS = 2_500;

/** GET eines Peers mit Zeitlimit; jeder Fehler als lesbare Meldung (fail loud im Bericht). */
export async function fetchPeer<T>(peer: HostMetricsPeer, path: string, schema: ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${peer.url.replace(/\/$/, "")}${path}`, { headers: { authorization: `Bearer ${peer.token}` }, signal: AbortSignal.timeout(PEER_TIMEOUT_MS) });
  } catch {
    throw new Error("nicht erreichbar");
  }
  // Alte Hubs kennen den Pfad nicht oder lassen ihn für Fleet-Token nicht zu.
  if (res.status === 404 || res.status === 403) throw new Error("Version zu alt — Hub auf diesem Host aktualisieren");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const parsed = schema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new Error("unbekanntes Antwortformat");
  return parsed.data;
}
