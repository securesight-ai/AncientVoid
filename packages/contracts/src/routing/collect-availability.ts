import { z } from "zod";
import { cloudAvailability, localAvailability, type LocalProbe, MeasurementSeries, QuotaObservation, RateLimitObservation } from "./availability.ts";
import type { ProviderAvailability } from "./environment.ts";
import type { RoutingPolicy } from "./policy.ts";

/** Eine HTTP-Antwort in der Form, die der Vertrag liest. */
export interface RoutingHttpResult {
  status: number;
  body: string;
}

/** Netzzugriff der Beobachtung — injiziert und in der Composition gebunden (N26); der Vertrag ruft nie selbst `fetch`. */
export type RoutingFetch = (url: string) => Promise<RoutingHttpResult>;

const AdapterId = z.string().min(1).max(64);
const Running = z.number().int().nonnegative();

/**
 * Eine Beobachtungsquelle je Anbieter: Kontingent-Stand und 429 in der Cloud, die Halogen-Endpunkte
 * und die Messserie lokal. Parallelität und Schwellen nimmt der Sammler aus der Policy.
 */
export const RoutingProviderSource = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("cloud"),
      adapter: AdapterId,
      quota: QuotaObservation.nullable(),
      rateLimit: RateLimitObservation.nullable(),
      running: Running,
    })
    .strict(),
  z
    .object({
      kind: z.literal("local"),
      adapter: AdapterId,
      healthUrl: z.string().min(1),
      metricsUrl: z.string().min(1),
      measurementSeries: MeasurementSeries,
      running: Running,
    })
    .strict(),
]);
export type RoutingProviderSource = z.infer<typeof RoutingProviderSource>;

export interface CollectAvailabilityInput {
  policy: RoutingPolicy;
  sources: readonly RoutingProviderSource[];
  fetch: RoutingFetch;
  /** ISO-8601 — die Uhr des Aufrufers. */
  now: string;
}

/** Kein 2xx von `/health` heißt: der Weg zum lokalen Anbieter steht nicht — ohne Verbindung oder mit Fehlercode. */
async function sondeLokal(quelle: Extract<RoutingProviderSource, { kind: "local" }>, fetch: RoutingFetch): Promise<LocalProbe> {
  let health: RoutingHttpResult;
  try {
    health = await fetch(quelle.healthUrl);
  } catch {
    return { tunnel: "down", detail: "keine Verbindung" };
  }
  if (health.status < 200 || health.status >= 300) return { tunnel: "down", detail: `HTTP ${health.status}` };
  let metrics: string | null = null;
  try {
    const antwort = await fetch(quelle.metricsUrl);
    if (antwort.status >= 200 && antwort.status < 300) metrics = antwort.body;
  } catch {
    // `/metrics` ist Zusatz: antwortet er nicht, bleibt die Belegung unbekannt — was daraus folgt, entscheidet `localAvailability`.
  }
  return { tunnel: "up", health: health.body, metrics };
}

/**
 * Beobachtet die Quellen und liefert die Verfügbarkeit je Adapter-Id, wie `routeTask` sie liest.
 * Die Ableitung ist rein (`cloudAvailability`, `localAvailability`); hier steht nur der Abruf,
 * Quelle für Quelle in der übergebenen Reihenfolge. Cloud-Quellen brauchen kein Netz.
 * Zeitgrenzen setzt die Bindung des Fetchers, nicht der Vertrag.
 */
export async function collectAvailability(input: CollectAvailabilityInput): Promise<Record<string, ProviderAvailability>> {
  const { policy, sources, fetch, now } = input;
  const verfuegbarkeit: Record<string, ProviderAvailability> = {};
  for (const quelle of sources) {
    const anbieter = policy.providers[quelle.adapter];
    // Ohne Policy-Eintrag hat der Anbieter kein Modell und damit nie einen Kandidaten.
    if (!anbieter) continue;
    const last = { running: quelle.running, parallelism: anbieter.parallelism };
    verfuegbarkeit[quelle.adapter] =
      quelle.kind === "cloud"
        ? cloudAvailability({ ...last, quota: quelle.quota, rateLimit: quelle.rateLimit, thresholds: policy.thresholds, now })
        : localAvailability({ ...last, measurementSeries: quelle.measurementSeries, probe: await sondeLokal(quelle, fetch) });
  }
  return verfuegbarkeit;
}
