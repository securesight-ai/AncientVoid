import { z } from "zod";
import { UsageQuota } from "../sessions/event.ts";
import type { RoutingReason, RoutingReasonCode } from "./decision.ts";
import type { ProviderAvailability } from "./environment.ts";
import { HalogenHealth, readBusySlots } from "./halogen.ts";
import type { RoutingThresholds } from "./policy.ts";
import type { RoutingTier } from "./task.ts";

/**
 * EPIC-P102 T102.3 (ADR-0159): Verfügbarkeit aus Beobachtungen, wie `routeTask` sie liest.
 * Rein — `now` kommt als Parameter. Cloud: der letzte Kontingent-Stand (ADR-0004) und die letzte
 * 429-Antwort. Lokal: die Antworten von Halogen, die Messserien-Sperre und die Parallelität.
 * Unbekannt gilt nie als frei (AC-P102-14).
 */

/** Der letzte gemeldete Kontingent-Stand (ADR-0004) und wann er gemeldet wurde. */
export const QuotaObservation = z
  .object({
    quota: UsageQuota,
    observedAt: z.string().min(1),
  })
  .strict();
export type QuotaObservation = z.infer<typeof QuotaObservation>;

/** Eine 429-Antwort: wann sie kam und welcher Reset dabei gemeldet wurde (null = keiner). */
export const RateLimitObservation = z
  .object({
    at: z.string().min(1),
    resetAt: z.string().min(1).nullable(),
  })
  .strict();
export type RateLimitObservation = z.infer<typeof RateLimitObservation>;

/** Eine laufende Messserie (P84/P87) belegt die GPU; `name` nennt sie im Grund. */
export const MeasurementSeries = z
  .object({
    active: z.boolean(),
    name: z.string().max(120).nullable(),
  })
  .strict();
export type MeasurementSeries = z.infer<typeof MeasurementSeries>;

/** Was der Weg zum lokalen Anbieter geantwortet hat: `down` heißt „nicht verfügbar (Tunnel)“. */
export const LocalProbe = z.discriminatedUnion("tunnel", [
  z
    .object({
      tunnel: z.literal("down"),
      detail: z.string().min(1).max(200),
    })
    .strict(),
  z
    .object({
      tunnel: z.literal("up"),
      /** Rohantwort von `/health` (JSON). */
      health: z.string(),
      /** Rohantwort von `/metrics`; null = der Endpunkt antwortete nicht. */
      metrics: z.string().nullable(),
    })
    .strict(),
]);
export type LocalProbe = z.infer<typeof LocalProbe>;

export interface CloudAvailabilityInput {
  quota: QuotaObservation | null;
  rateLimit: RateLimitObservation | null;
  running: number;
  parallelism: number;
  thresholds: RoutingThresholds;
  /** ISO-8601 — die Uhr des Aufrufers. */
  now: string;
}

export interface LocalAvailabilityInput {
  probe: LocalProbe;
  measurementSeries: MeasurementSeries;
  running: number;
  parallelism: number;
}

interface Last {
  reserve: number | null;
  running: number;
}

const EINE_MINUTE_MS = 60_000;
/** Reserve für Planung und Review: ein knapper Anbieter nimmt nur noch Stufe S an. */
const RESERVE_STUFE: RoutingTier = "S";

const grund = (code: RoutingReasonCode, text: string): RoutingReason => ({ code, text });
const prozent = (anteil: number): string => `${Math.round(anteil * 100)} %`;

function ausgeschlossen(code: RoutingReasonCode, text: string, until: string | null, last: Last): ProviderAvailability {
  return { state: "excluded", until, reason: grund(code, text), reserve: last.reserve, running: last.running };
}

function knapp(code: RoutingReasonCode, text: string, last: Last): ProviderAvailability {
  return { state: "scarce", minTier: RESERVE_STUFE, reason: grund(code, text), reserve: last.reserve, running: last.running };
}

/** Der Anbieter nimmt nichts mehr an, solange seine Parallelität erreicht ist. */
function anDerParallelitaetsgrenze(last: Last, parallelism: number): ProviderAvailability | null {
  return last.running >= parallelism
    ? ausgeschlossen("parallelism_limit", `Parallelität erreicht (${last.running} von ${parallelism} Dispatches)`, null, last)
    : null;
}

/** Restreserve aus dem höchsten Verbrauch, auf vier Stellen gerundet (1 − 0,72 ist sonst 0,28000…). */
function restreserve(verbraucht: number): number {
  return Math.round((1 - verbraucht) * 1e4) / 1e4;
}

/**
 * Ein Cloud-Anbieter. Die Reihenfolge der Gründe ist die Stärke der Sperre:
 * 429 → Kontingent erschöpft → Parallelität erreicht → unbekannt oder knapp → frei.
 */
export function cloudAvailability(input: CloudAvailabilityInput): ProviderAvailability {
  const { quota, rateLimit, running, parallelism, thresholds, now } = input;
  const jetzt = Date.parse(now);
  const frist = thresholds.quotaStaleAfterMin * EINE_MINUTE_MS;

  // Frisch ist ein Stand nur innerhalb der Frist; fehlt er oder ist er älter, ist er unbekannt —
  // und zählt wie knapp, nie als frei (AC-P102-14).
  const alter = quota === null ? Number.NaN : jetzt - Date.parse(quota.observedAt);
  const frisch = Number.isFinite(alter) && alter >= 0 && alter <= frist;
  const hoechster = frisch && quota !== null ? Math.max(...quota.quota.windows.map((fenster) => fenster.utilization)) : null;
  const last: Last = { reserve: hoechster === null ? null : restreserve(hoechster), running };

  // 429: ausgeschlossen bis zum gemeldeten Reset. Ohne lesbaren Reset, solange die Antwort so frisch
  // ist wie ein Kontingent-Stand — danach gelten wieder die Regeln für den Stand.
  if (rateLimit !== null) {
    const gesehen = Date.parse(rateLimit.at);
    const reset = rateLimit.resetAt === null ? Number.NaN : Date.parse(rateLimit.resetAt);
    if (Number.isFinite(reset) ? reset > jetzt : Number.isFinite(jetzt) && jetzt - gesehen >= 0 && jetzt - gesehen <= frist) {
      const gemeldet = Number.isFinite(reset);
      const bis = gemeldet ? rateLimit.resetAt! : new Date(gesehen + frist).toISOString();
      return ausgeschlossen("rate_limited", `429-Antwort${gemeldet ? "" : " ohne gemeldeten Reset"}: ausgeschlossen bis ${bis}`, bis, last);
    }
  }

  if (hoechster !== null && quota !== null) {
    if (hoechster >= thresholds.quotaExhaustedAt) {
      // Bis zum spätesten Reset der erschöpften Fenster — erst dann hat jedes wieder Luft.
      const bis = quota.quota.windows
        .filter((fenster) => fenster.utilization >= thresholds.quotaExhaustedAt)
        .map((fenster) => fenster.resetsAt)
        .reduce((spaetester, at) => (Date.parse(at) > Date.parse(spaetester) ? at : spaetester));
      return ausgeschlossen("quota_exhausted", `Kontingent ${prozent(hoechster)} verbraucht: ausgeschlossen bis ${bis}`, bis, last);
    }
    const grenze = anDerParallelitaetsgrenze(last, parallelism);
    if (grenze) return grenze;
    if (hoechster >= thresholds.quotaScarceAt) {
      return knapp("quota_scarce", `Kontingent ${prozent(hoechster)} verbraucht: nur noch Stufe S (Reserve für Planung und Review)`, last);
    }
    return { state: "free", reserve: last.reserve, running };
  }

  const grenze = anDerParallelitaetsgrenze(last, parallelism);
  if (grenze) return grenze;
  return knapp("quota_unknown", `Stand unbekannt (${quota === null ? "keine Meldung" : `Stand älter als ${thresholds.quotaStaleAfterMin} min`}): wie knapp behandelt, nur Stufe S`, last);
}

function jsonLesen(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** ` (status: …)`, wenn `/health` einen Status nannte — sonst nichts. */
function gemeldeterStatus(roh: unknown): string {
  if (roh === null || typeof roh !== "object" || !("status" in roh)) return "";
  const status: unknown = (roh as { status: unknown }).status;
  return typeof status === "string" && status ? ` (status: ${status})` : "";
}

/**
 * Der lokale Anbieter. Die Reihenfolge der Gründe ist die Stärke der Sperre:
 * Messserie → Tunnel → /health nicht grün → Belegung unbekannt → kein Slot frei → Parallelität → frei.
 */
export function localAvailability(input: LocalAvailabilityInput): ProviderAvailability {
  const { probe, measurementSeries, running, parallelism } = input;
  // Lokal gibt es keine Kontingent-Reserve.
  const last: Last = { reserve: null, running };

  // Eine laufende Messserie belegt die GPU; L bleibt gesperrt, damit Messwerte nicht verfälscht werden.
  if (measurementSeries.active) {
    const name = measurementSeries.name === null ? "" : ` (${measurementSeries.name})`;
    return ausgeschlossen("measurement_lock", `Messserie läuft${name}: L gesperrt, damit Messwerte nicht verfälscht werden`, null, last);
  }
  // Fällt der Tunnel, ist L „nicht verfügbar (Tunnel)“ — ein Zustand des Anbieters, kein Fehler des Laufs.
  if (probe.tunnel === "down") return ausgeschlossen("tunnel_down", `nicht verfügbar (Tunnel) — ${probe.detail}`, null, last);

  const roh = jsonLesen(probe.health);
  const health = HalogenHealth.safeParse(roh);
  if (!health.success || health.data.status !== "ok") return ausgeschlossen("local_unhealthy", `Halogen /health nicht grün${gemeldeterStatus(roh)}`, null, last);

  const { slots, queued } = health.data;
  const belegt = probe.metrics === null ? null : readBusySlots(probe.metrics);
  if (slots === undefined) return ausgeschlossen("slot_unknown", "Belegung unbekannt: /health nennt keine Slotzahl", null, last);
  if (belegt === null) {
    return ausgeschlossen("slot_unknown", probe.metrics === null ? "Belegung unbekannt: /metrics nicht lesbar" : "Belegung unbekannt: /metrics ohne Zähler für belegte Slots", null, last);
  }
  if (belegt >= slots) {
    const wartend = queued === undefined || queued === 0 ? "" : `, ${queued} warten`;
    return ausgeschlossen("local_busy", `Kein Slot frei: ${belegt} von ${slots} belegt${wartend}`, null, last);
  }
  return anDerParallelitaetsgrenze(last, parallelism) ?? { state: "free", reserve: null, running };
}
